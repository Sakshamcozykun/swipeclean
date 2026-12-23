const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeImage,
  nativeTheme,
  shell,
  Menu,
} = require('electron')
const path = require('node:path')
const os = require('node:os')
const fsp = require('node:fs/promises')
const fs = require('node:fs')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const archiver = require('archiver')
const {
  isPathInside,
  isDriveRoot,
  isProtectedRoot,
  shouldSkipDirectory,
  shouldSkipFile,
} = require('./lib/paths.cjs')
const {
  categoryForExtension,
  formatBytes,
  buildReasons,
  clutterScore,
  folderScore,
  looksLikeBundle,
  normalizeFilters,
  normalizeSort,
  candidateComparator,
} = require('./lib/classify.cjs')
const { summarizeFolder } = require('./lib/folders.cjs')
const { createReviewMemory } = require('./lib/review-memory.cjs')
const { createSessionStore } = require('./lib/session-store.cjs')
const { createJunkCleaner } = require('./lib/junk-cleaner.cjs')

const execFileAsync = promisify(execFile)

const DEV_URL = process.env.VITE_DEV_SERVER_URL
const MAX_FOLDERS = 12
const MAX_FILES = 40_000
const MAX_DIRS = 20_000
const MAX_CANDIDATES = 300
const MAX_DEPTH = 12
const DAILY_GOAL = 10

let mainWindow = null
let activeScan = null
let scanIsRunning = false
let allowedRoots = []
let scannedMeta = new Map()
let folderMeta = new Map()
let thumbnailCache = new Map()
let sprint = null
let driveCache = { at: 0, drives: [] }
let stagedSession = null
let commitIsRunning = false

const reviewMemory = createReviewMemory({
  getUserDataPath: () => app.getPath('userData'),
  resolveRoot: (candidate) => rootForPath(candidate),
})
const sessionStore = createSessionStore({
  getUserDataPath: () => app.getPath('userData'),
})
const junkCleaner = createJunkCleaner({
  isBusy: () => {
    if (scanIsRunning) return 'Finish the current sweep before cleaning junk.'
    if (commitIsRunning) return 'Finish the sprint first.'
    return null
  },
})

function sendProgress(event, payload) {
  if (!event.sender.isDestroyed()) {
    event.sender.send('scan:progress', payload)
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function rootForPath(targetPath) {
  const lower = targetPath.toLowerCase()
  let best = null
  for (const root of allowedRoots) {
    const rootLower = root.toLowerCase()
    if (lower === rootLower || isPathInside(root, targetPath)) {
      if (!best || root.length > best.length) best = root
    }
  }
  return best
}


/* ------------------------------------------------------------------ */
/* Drives and scan scopes                                              */
/* ------------------------------------------------------------------ */

async function listFixedDrives() {
  if (process.platform !== 'win32') return []
  if (Date.now() - driveCache.at < 30_000) return driveCache.drives

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -eq 3 } | Select-Object DeviceID,VolumeName,Size,FreeSpace | ConvertTo-Json -Compress',
      ],
      { timeout: 8000, windowsHide: true },
    )
    const parsed = JSON.parse(stdout.trim() || '[]')
    const drives = (Array.isArray(parsed) ? parsed : [parsed]).map((drive) => ({
      path: `${drive.DeviceID}\\`,
      label: drive.VolumeName
        ? `${drive.VolumeName} (${drive.DeviceID})`
        : `Local disk (${drive.DeviceID})`,
      total: Number(drive.Size) || 0,
      free: Number(drive.FreeSpace) || 0,
    }))
    driveCache = { at: Date.now(), drives }
    return drives
  } catch {
    return driveCache.drives
  }
}

function knownUserFolders() {
  const paths = []
  for (const name of ['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos']) {
    try {
      const folder = app.getPath(name)
      if (folder) paths.push(folder)
    } catch {
      // The folder is not defined on this machine.
    }
  }
  return paths
}

async function resolveRequestRoots(request, rejected) {
  const roots = []
  const seen = new Set()

  const add = async (candidate, options = {}) => {
    if (typeof candidate !== 'string' || candidate.length === 0) return
    const resolved = path.resolve(candidate)
    const key = resolved.toLowerCase()
    if (seen.has(key)) return

    const reject = (reason) => {
      if (!options.quiet) rejected.push({ path: resolved, reason })
    }

    if (options.allowDriveRoot) {
      if (!isDriveRoot(resolved)) {
        reject('That is not a drive root.')
        return
      }
    } else if (isProtectedRoot(resolved)) {
      reject('This is a protected system location.')
      return
    }

    try {
      const stats = await fsp.lstat(resolved)
      if (!stats.isDirectory() || stats.isSymbolicLink()) {
        reject('Not a regular folder.')
        return
      }
      seen.add(key)
      roots.push(resolved)
    } catch {
      reject('This folder could not be read.')
    }
  }

  if (request.scope === 'drive') {
    const drive = typeof request.drive === 'string' ? request.drive : ''
    if (!drive || !isDriveRoot(path.resolve(drive))) {
      rejected.push({ path: drive || 'This PC', reason: 'Choose a drive to scan.' })
      return []
    }
    await add(drive, { allowDriveRoot: true })
    return roots
  }

  if (request.scope === 'device') {
    for (const folder of knownUserFolders()) {
      await add(folder, { quiet: true })
    }

    const systemDrive = path.parse(os.homedir()).root.toLowerCase()
    for (const drive of await listFixedDrives()) {
      if (drive.path.toLowerCase() === systemDrive) continue
      for (const name of ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos']) {
        await add(path.join(drive.path, name), { quiet: true })
      }
    }
    return roots
  }

  const requestedFolders = Array.isArray(request.folders) ? request.folders : []
  for (const folder of requestedFolders.slice(0, MAX_FOLDERS)) {
    await add(folder)
  }
  return roots
}


/* ------------------------------------------------------------------ */
/* ZIP archive sink                                                    */
/* ------------------------------------------------------------------ */

function archiveStamp() {
  const now = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours(),
  )}.${pad(now.getMinutes())}`
}

function defaultArchivePath() {
  return path.join(
    app.getPath('downloads'),
    'SwipeClean Archive',
    `SwipeClean ${archiveStamp()}.zip`,
  )
}

async function ensureArchive() {
  if (!sprint || sprint.destination !== 'zip') {
    throw new Error('ZIP destination is not selected for this sprint.')
  }
  if (sprint.archive) return sprint.archive
  if (!sprint.archivePath) {
    throw new Error('Choose where to save the archive first.')
  }

  await fsp.mkdir(path.dirname(sprint.archivePath), { recursive: true })
  const output = fs.createWriteStream(sprint.archivePath)
  const archive = archiver('zip', { zlib: { level: 6 } })

  archive.on('warning', (error) => {
    if (error.code !== 'ENOENT') console.warn('Archive warning:', error.message)
  })
  archive.on('error', (error) => {
    console.error('Archive error:', error.message)
  })
  archive.pipe(output)

  sprint.archive = archive
  sprint.archiveOutput = output
  return archive
}

function uniqueArchiveName(baseName) {
  let name = baseName
  let counter = 1
  while (sprint.names.has(name.toLowerCase())) {
    const slash = baseName.endsWith('/') ? '/' : ''
    name = `${baseName.replace(/\/$/, '')} (${counter})${slash}`
    counter += 1
  }
  sprint.names.add(name.toLowerCase())
  return name
}

async function queueArchiveItem(targetPath, kind) {
  const archive = await ensureArchive()
  const root = rootForPath(targetPath) || path.parse(targetPath).root
  let relative = path.relative(root, targetPath)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    relative = path.basename(targetPath)
  }

  let entryName = relative.split(path.sep).join('/')
  if (kind === 'folder') {
    entryName = uniqueArchiveName(`${entryName.replace(/\/$/, '')}/`)
    archive.directory(targetPath, entryName)
  } else {
    entryName = uniqueArchiveName(entryName)
    archive.file(targetPath, { name: entryName })
  }

  sprint.pending.push({ path: targetPath, kind, entryName })
  sprint.archived = (sprint.archived || 0) + 1
}

async function finishArchive() {
  if (!sprint || !sprint.archive) {
    return { ok: true, archivePath: null, archived: 0 }
  }

  const archive = sprint.archive
  const output = sprint.archiveOutput
  const archivePath = sprint.archivePath
  const pending = sprint.pending.slice()

  const outcome = await new Promise((resolve) => {
    let settled = false
    let timeout = null
    const done = (error) => {
      if (settled) return
      settled = true
      if (timeout) clearTimeout(timeout)
      resolve({ error })
    }

    output.on('close', () => done(null))
    output.on('error', (error) => done(error))
    archive.on('error', (error) => done(error))
    timeout = setTimeout(
      () => done(new Error('Timed out while sealing the archive.')),
      120_000,
    )

    void archive.finalize().catch((error) => done(error))
  })

  sprint.archive = null
  sprint.archiveOutput = null
  sprint.pending = []

  if (outcome.error) {
    return {
      ok: false,
      archivePath,
      archived: pending.length,
      error: outcome.error?.message || 'The archive could not be sealed. Nothing was deleted.',
    }
  }

  let deleted = 0
  let failed = 0
  const failedItems = []
  for (const item of pending) {
    try {
      await fsp.rm(item.path, { recursive: item.kind === 'folder', force: true })
      deleted += 1
    } catch (error) {
      failed += 1
      failedItems.push({ path: item.path, error: error?.message || 'Could not be removed.' })
    }
  }

  return {
    ok: true,
    archivePath,
    archived: pending.length,
    deleted,
    failed,
    failedItems,
  }
}

/* ------------------------------------------------------------------ */
/* Scanner                                                             */
/* ------------------------------------------------------------------ */

async function scanFolders(event, request) {
  const startedAt = Date.now()
  const createdAt = new Date().toISOString()
  const rejected = []

  const roots = await resolveRequestRoots(request, rejected)
  if (roots.length === 0) {
    return {
      ok: false,
      error: rejected[0]?.reason || 'Choose at least one readable folder.',
      rejected,
    }
  }

  const filters = normalizeFilters(request.filters)
  const sortBy = normalizeSort(request.sortBy)
  const destination = request.destination === 'zip' ? 'zip' : 'recycle'
  let archivePath = null
  if (destination === 'zip') {
    if (typeof request.archivePath !== 'string' || request.archivePath.length === 0) {
      return { ok: false, error: 'Choose where to save this sprint’s archive.', rejected }
    }
    archivePath = path.resolve(request.archivePath)
    if (!archivePath.toLowerCase().endsWith('.zip')) archivePath = `${archivePath}.zip`
  }
  const archivePathLower = archivePath ? archivePath.toLowerCase() : null

  allowedRoots = roots
  scannedMeta = new Map()
  folderMeta = new Map()
  thumbnailCache = new Map()
  activeScan = { cancelled: false }

  sprint = {
    destination,
    archivePath,
    archive: null,
    archiveOutput: null,
    pending: [],
    names: new Set(),
    archived: 0,
  }

  const reviewMaps = new Map()
  for (const root of roots) {
    const store = await reviewMemory.load(root)
    reviewMaps.set(root, store.entries)
  }

  const files = []
  const bundles = []
  const stack = roots.map((root) => ({ dir: root, depth: 0, root }))
  let foldersScanned = 0
  let filesSkipped = 0
  let reviewedSkipped = 0
  let hitFileLimit = false
  let hitDirLimit = false
  let lastProgressAt = 0

  try {
    while (stack.length > 0) {
      if (activeScan.cancelled) break
      if (foldersScanned >= MAX_DIRS) {
        hitDirLimit = true
        break
      }
      const current = stack.pop()
      let entries

      try {
        entries = await fsp.readdir(current.dir, { withFileTypes: true })
      } catch {
        continue
      }

      foldersScanned += 1
      entries.sort((a, b) => a.name.localeCompare(b.name))

      if (current.depth >= 1 && looksLikeBundle(current.dir, entries, current.depth)) {
        const summary = await summarizeFolder(current.dir)
        const reviewMap = reviewMaps.get(current.root)
        if (reviewMap && reviewMemory.isFolderReviewed(reviewMap, current.dir, summary)) {
          reviewedSkipped += 1
        } else {
          bundles.push({ path: current.dir, root: current.root, summary })
        }

        const nowBundle = Date.now()
        if (nowBundle - lastProgressAt > 120) {
          lastProgressAt = nowBundle
          sendProgress(event, {
            phase: 'walking',
            scanned: files.length,
            foldersScanned,
            skipped: filesSkipped,
            currentPath: current.dir,
          })
        }
        continue
      }

      for (const entry of entries) {
        if (activeScan.cancelled) break
        const fullPath = path.join(current.dir, entry.name)

        if (entry.isSymbolicLink()) {
          filesSkipped += 1
          continue
        }

        if (entry.isDirectory()) {
          if (
            current.depth < MAX_DEPTH &&
            !shouldSkipDirectory(entry.name, current.depth + 1)
          ) {
            stack.push({
              dir: fullPath,
              depth: current.depth + 1,
              root: current.root,
            })
          }
          continue
        }

        if (entry.isFile()) {
          if (shouldSkipFile(entry.name)) {
            filesSkipped += 1
            continue
          }
          files.push({ path: fullPath, root: current.root })
          if (files.length >= MAX_FILES) {
            hitFileLimit = true
            break
          }
        }
      }

      const now = Date.now()
      if (now - lastProgressAt > 120) {
        lastProgressAt = now
        sendProgress(event, {
          phase: 'walking',
          scanned: files.length,
          foldersScanned,
          skipped: filesSkipped,
          currentPath: current.dir,
        })
      }

      if (hitFileLimit) break
    }

    if (activeScan.cancelled) {
      return { ok: false, cancelled: true, rejected }
    }

    const totalToInspect = files.length
    const records = []
    const duplicateKeys = new Map()
    const now = Date.now()

    for (let offset = 0; offset < files.length; offset += 100) {
      if (activeScan.cancelled) break
      const batch = files.slice(offset, offset + 100)
      const inspected = await Promise.all(
        batch.map(async ({ path: filePath, root }) => {
          try {
            const name = path.basename(filePath)
            const extension = path.extname(name).slice(1).toLowerCase()
            const category = categoryForExtension(extension)

            // Never offer the sprint's own archive (or an older archive in the
            // same spot) as something to discard.
            if (archivePathLower && filePath.toLowerCase() === archivePathLower) {
              return null
            }

            if (filters.categories.length > 0 && !filters.categories.includes(category)) {
              return null
            }

            const stats = await fsp.lstat(filePath)
            if (!stats.isFile() || stats.isSymbolicLink()) return null

            const reviewMap = reviewMaps.get(root)
            if (reviewMap && reviewMemory.isFileReviewed(reviewMap, filePath, stats)) {
              reviewedSkipped += 1
              return null
            }

            const ageDays = Math.max(0, (now - stats.mtimeMs) / 86_400_000)
            if (stats.size < filters.minBytes || ageDays < filters.olderThanDays) {
              return null
            }

            const duplicateKey = `${stats.size}:${name.toLowerCase()}`
            return {
              path: filePath,
              root,
              name,
              extension,
              category,
              size: stats.size,
              modifiedAt: stats.mtimeMs,
              ageDays,
              duplicateKey,
            }
          } catch {
            return null
          }
        }),
      )

      for (const record of inspected) {
        if (!record) continue
        duplicateKeys.set(record.duplicateKey, (duplicateKeys.get(record.duplicateKey) || 0) + 1)
        records.push(record)
      }

      const nowProgress = Date.now()
      if (nowProgress - lastProgressAt > 120 || offset + 100 >= files.length) {
        lastProgressAt = nowProgress
        sendProgress(event, {
          phase: 'analyzing',
          scanned: Math.min(offset + batch.length, totalToInspect),
          total: totalToInspect,
          foldersScanned,
          skipped: filesSkipped,
        })
      }
    }

    if (activeScan.cancelled) {
      return { ok: false, cancelled: true, rejected }
    }

    sendProgress(event, {
      phase: 'sorting',
      scanned: records.length + bundles.length,
      total: records.length + bundles.length,
      foldersScanned,
      skipped: filesSkipped,
    })

    await sleep(180)

    const fileCandidates = records.map((record) => {
      const duplicateCount = duplicateKeys.get(record.duplicateKey) || 1
      const analysis = { ...record, filePath: record.path, duplicateCount }
      const score = clutterScore(analysis)
      const reasons = buildReasons(analysis)

      return {
        id: record.path,
        path: record.path,
        name: record.name,
        extension: record.extension,
        category: record.category,
        size: record.size,
        modifiedAt: record.modifiedAt,
        ageDays: Math.round(record.ageDays),
        duplicateCount,
        score,
        reasons,
        folderName: path.basename(path.dirname(record.path)),
        relativePath: path.relative(record.root, record.path),
        rootName: path.basename(record.root) || record.root,
        isFolder: false,
      }
    })

    const folderCandidates = bundles
      .filter((bundle) => {
        if (filters.categories.length > 0) return false
        const ageDays = Math.max(0, (now - bundle.summary.modifiedAt) / 86_400_000)
        if (bundle.summary.size < filters.minBytes) return false
        if (ageDays < filters.olderThanDays) return false
        return true
      })
      .map((bundle) => {
        const { summary } = bundle
        const ageDays = Math.max(0, (now - summary.modifiedAt) / 86_400_000)
        const countLabel = summary.partial
          ? `${summary.fileCount.toLocaleString()}+ files`
          : `${summary.fileCount.toLocaleString()} files`

        return {
          id: bundle.path,
          path: bundle.path,
          name: path.basename(bundle.path),
          extension: 'folder',
          category: 'folder',
          size: summary.size,
          modifiedAt: summary.modifiedAt,
          ageDays: Math.round(ageDays),
          duplicateCount: 1,
          score: folderScore({ ...summary, ageDays }),
          reasons: [
            `Folder pack · ${countLabel}`,
            `${formatBytes(summary.size)} together`,
          ],
          folderName: path.basename(path.dirname(bundle.path)),
          relativePath: path.relative(bundle.root, bundle.path),
          rootName: path.basename(bundle.root) || bundle.root,
          isFolder: true,
          fileCount: summary.fileCount,
          partial: summary.partial,
        }
      })

    const candidates = [...fileCandidates, ...folderCandidates]
      .sort(candidateComparator(sortBy))
      .slice(0, MAX_CANDIDATES)

    scannedMeta = new Map(
      candidates
        .filter((file) => !file.isFolder)
        .map((file) => [file.path, { size: file.size, modifiedAt: file.modifiedAt }]),
    )
    folderMeta = new Map(
      candidates
        .filter((file) => file.isFolder)
        .map((file) => [
          file.path,
          {
            size: file.size,
            modifiedAt: file.modifiedAt,
            fileCount: file.fileCount,
            partial: Boolean(file.partial),
          },
        ]),
    )

    const potentialBytes = candidates.reduce((total, file) => total + file.size, 0)
    const candidateCountBeforeLimit = fileCandidates.length + folderCandidates.length
    const elapsed = Date.now() - startedAt

    sendProgress(event, {
      phase: 'done',
      scanned: records.length,
      total: records.length,
      foldersScanned,
      skipped: filesSkipped,
    })

    return {
      ok: true,
      files: candidates,
      rejected,
      meta: {
        scannedFiles: files.length,
        candidateCount: candidateCountBeforeLimit,
        shownCandidates: candidates.length,
        foldersScanned,
        skipped: filesSkipped,
        reviewedSkipped,
        potentialBytes,
        roots,
        truncated: hitFileLimit || hitDirLimit || candidateCountBeforeLimit > MAX_CANDIDATES,
        elapsedMs: elapsed,
        createdAt,
        dailyGoal: DAILY_GOAL,
        destination,
        archivePath,
        scope: request.scope === 'device' || request.scope === 'drive' ? request.scope : 'folders',
        sortBy,
        bundles: folderCandidates.length,
      },
    }
  } finally {
    activeScan = null
  }
}

/* ------------------------------------------------------------------ */
/* IPC                                                                 */
/* ------------------------------------------------------------------ */

ipcMain.handle('folders:pick', async () => {
  if (!mainWindow) return { paths: [], rejected: [] }

  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose folders to clean',
    buttonLabel: 'Add folders',
    properties: ['openDirectory', 'multiSelections'],
  })

  if (result.canceled) return { paths: [], rejected: [] }

  const paths = []
  const rejected = []
  const seen = new Set()

  for (const selected of result.filePaths) {
    const resolved = path.resolve(selected)
    const key = resolved.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    if (isProtectedRoot(resolved)) {
      rejected.push({ path: resolved, reason: 'This is a protected system location.' })
      continue
    }

    try {
      const stats = await fsp.lstat(resolved)
      if (!stats.isDirectory() || stats.isSymbolicLink()) {
        rejected.push({ path: resolved, reason: 'Not a regular folder.' })
        continue
      }
      paths.push(resolved)
    } catch {
      rejected.push({ path: resolved, reason: 'This folder could not be read.' })
    }
  }

  return { paths, rejected }
})

ipcMain.handle('drives:list', async () => {
  return listFixedDrives()
})

ipcMain.handle('archive:pick', async (_event, defaultName) => {
  if (!mainWindow) return null

  const suggested =
    typeof defaultName === 'string' && defaultName.trim().length > 0
      ? defaultName.trim()
      : `SwipeClean ${archiveStamp()}.zip`
  const defaultPath = path.join(app.getPath('downloads'), 'SwipeClean Archive', suggested)

  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Choose where discarded items go',
    defaultPath,
    buttonLabel: 'Use this archive',
    filters: [{ name: 'ZIP archive', extensions: ['zip'] }],
  })

  if (result.canceled || !result.filePath) return null
  return result.filePath.toLowerCase().endsWith('.zip')
    ? result.filePath
    : `${result.filePath}.zip`
})

ipcMain.handle('scan:start', async (event, request) => {
  if (scanIsRunning) {
    return { ok: false, error: 'A scan is already running.' }
  }
  if (junkCleaner.isRunning()) {
    return { ok: false, error: 'A junk clean is running. Give it a moment.' }
  }
  if (commitIsRunning) {
    return { ok: false, error: 'The sprint is still being finished.' }
  }
  if (!request || typeof request !== 'object') {
    return { ok: false, error: 'Choose where and what to scan first.' }
  }

  scanIsRunning = true
  try {
    if (sprint?.archive) {
      await finishArchive()
    }
    await clearStoredSession()
    return await scanFolders(event, request)
  } catch (error) {
    console.error('Scan failed:', error)
    return {
      ok: false,
      error: 'The scan hit an unexpected problem. Please try a smaller folder.',
    }
  } finally {
    scanIsRunning = false
    activeScan = null
  }
})

ipcMain.handle('scan:cancel', async () => {
  if (activeScan) activeScan.cancelled = true
  return true
})

async function validateDiscard(targetPath, resolvedKind) {
  if (!rootForPath(targetPath)) {
    return { ok: false, error: 'This item is not part of the current sweep.' }
  }

  try {
    if (resolvedKind === 'file') {
      const meta = scannedMeta.get(targetPath)
      if (!meta) {
        return { ok: false, error: 'This file is not part of the current sweep.' }
      }

      const stats = await fsp.lstat(targetPath)
      if (!stats.isFile() || stats.isSymbolicLink()) {
        return { ok: false, error: 'That item is not a regular file.' }
      }
      if (stats.size !== meta.size || Math.abs(stats.mtimeMs - meta.modifiedAt) > 5) {
        return {
          ok: false,
          error: 'This file changed since the sweep began. Scan again to review it.',
        }
      }
    } else {
      const meta = folderMeta.get(targetPath)
      if (!meta) {
        return { ok: false, error: 'This folder pack is not part of the current sweep.' }
      }

      const summary = await summarizeFolder(targetPath)
      const countChanged = summary.fileCount !== meta.fileCount
      const sizeChanged = Math.abs(summary.size - meta.size) > Math.max(2048, meta.size * 0.02)
      if (countChanged || sizeChanged) {
        return {
          ok: false,
          error: 'This folder pack changed since the sweep began. Scan again to review it.',
        }
      }
    }
  } catch {
    return { ok: false, error: 'That item is no longer available.' }
  }

  if (sprint?.destination === 'zip' && sprint.archivePath) {
    const archiveLower = path.resolve(sprint.archivePath).toLowerCase()
    const targetLower = path.resolve(targetPath).toLowerCase()
    const containsArchive =
      targetLower === archiveLower ||
      (resolvedKind === 'folder' && isPathInside(targetPath, sprint.archivePath))
    if (containsArchive) {
      return {
        ok: false,
        error: 'That item contains this sprint’s archive. Pick a different archive location first.',
      }
    }
  }

  return { ok: true }
}

async function discardScannedItem(targetPath, resolvedKind) {
  const verdict = await validateDiscard(targetPath, resolvedKind)
  if (!verdict.ok) return verdict

  try {
    if (sprint?.destination === 'zip') {
      await queueArchiveItem(targetPath, resolvedKind)
    } else {
      await shell.trashItem(targetPath)
    }

    scannedMeta.delete(targetPath)
    folderMeta.delete(targetPath)
    thumbnailCache.delete(targetPath)
    return { ok: true }
  } catch (error) {
    console.error('Unable to discard item:', error)
    const zipMode = sprint?.destination === 'zip'
    return {
      ok: false,
      error: zipMode
        ? 'Could not add this item to the archive. Nothing was removed.'
        : 'Windows could not move this item to the Recycle Bin. It may be open or read-only.',
    }
  }
}

/* ------------------------------------------------------------------ */
/* Staged sprint session                                               */
/* ------------------------------------------------------------------ */

/**
 * Cross-checks the renderer's queue against what this run actually scanned.
 * Anything the renderer made up, or that changed since the scan, is dropped so
 * it can never be deleted.
 */
function authorizedEntries(queue) {
  const entries = []
  for (const file of queue) {
    const kind = file.isFolder ? 'folder' : 'file'
    if (kind === 'folder') {
      const meta = folderMeta.get(file.path)
      if (!meta) continue
      entries.push({
        path: file.path,
        kind,
        size: meta.size,
        modifiedAt: meta.modifiedAt,
        fileCount: meta.fileCount,
        partial: Boolean(meta.partial),
      })
    } else {
      const meta = scannedMeta.get(file.path)
      if (!meta) continue
      entries.push({
        path: file.path,
        kind,
        size: meta.size,
        modifiedAt: meta.modifiedAt,
      })
    }
  }
  return entries
}

async function loadSavedSession() {
  try {
    const parsed = await sessionStore.read()
    if (!parsed || parsed.version !== 1) throw new Error('Unknown session format.')

    // A previous run quit while committing. Decisions are no longer reliable.
    if (parsed.status === 'committing') {
      await clearStoredSession()
      return null
    }

    const queue = sessionStore.queueFromSaved(parsed.queue)
    if (queue.length === 0) return null

    const decisions = sessionStore.normalizeSavedDecisions(parsed.decisions, queue.length)
    const index = Math.max(0, Math.min(queue.length, Math.round(Number(parsed.index) || 0)))
    const roots = Array.isArray(parsed.roots)
      ? parsed.roots.filter((root) => typeof root === 'string')
      : []
    const authorized = Array.isArray(parsed.authorized)
      ? parsed.authorized.filter(
          (entry) =>
            entry &&
            typeof entry.path === 'string' &&
            (entry.kind === 'folder' || entry.kind === 'file') &&
            Number.isFinite(Number(entry.size)) &&
            Number.isFinite(Number(entry.modifiedAt)),
        )
      : []

    if (!parsed.settings || typeof parsed.settings !== 'object') return null
    if (queue.length !== authorized.length) {
      // The authorization map is incomplete, so this session cannot be resumed safely.
      await clearStoredSession()
      return null
    }

    return {
      version: 1,
      status: 'active',
      savedAt: Number(parsed.savedAt) || Date.now(),
      startedAt: Number(parsed.startedAt) || Date.now(),
      queue,
      index,
      decisions,
      meta: parsed.meta,
      settings: parsed.settings,
      roots,
      authorized,
    }
  } catch {
    return null
  }
}

async function clearStoredSession() {
  await sessionStore.wait()
  stagedSession = null
  allowedRoots = []
  scannedMeta = new Map()
  folderMeta = new Map()
  thumbnailCache = new Map()
  if (sprint?.archive) {
    try {
      sprint.archive.destroy()
    } catch {
      // The archive is already closed.
    }
  }
  sprint = null
  try {
    await sessionStore.remove()
  } catch {
    // Nothing to remove.
  }
}

function hydrateSession(saved) {
  allowedRoots = saved.roots
  scannedMeta = new Map()
  folderMeta = new Map()
  for (const entry of saved.authorized) {
    if (entry.kind === 'folder') {
      folderMeta.set(entry.path, {
        size: Number(entry.size),
        modifiedAt: Number(entry.modifiedAt),
        fileCount: Number(entry.fileCount) || 0,
        partial: Boolean(entry.partial),
      })
    } else {
      scannedMeta.set(entry.path, {
        size: Number(entry.size),
        modifiedAt: Number(entry.modifiedAt),
      })
    }
  }
  const destination = saved.settings.destination === 'zip' ? 'zip' : 'recycle'
  sprint = {
    destination,
    archivePath: typeof saved.settings.archivePath === 'string' ? saved.settings.archivePath : null,
    archive: null,
    archiveOutput: null,
    pending: [],
    names: new Set(),
    archived: 0,
  }
  stagedSession = saved
}

async function recordCommittedReviews(saved, successes) {
  for (let position = 0; position < saved.decisions.length; position += 1) {
    const decision = saved.decisions[position]
    const file = saved.queue[position]
    if (!decision || !file) continue
    if (decision === 'trash' && !successes.has(file.path)) continue

    try {
      await reviewMemory.record({
        path: file.path,
        size: file.size,
        modifiedAt: file.modifiedAt,
        decision,
        kind: file.isFolder ? 'folder' : 'file',
        fileCount: file.fileCount,
      })
    } catch {
      // Review memory is best effort. Deletion results still stand.
    }
  }
}

async function commitStagedSession() {
  if (commitIsRunning) {
    return { ok: false, error: 'A sprint is already being finished.' }
  }
  if (scanIsRunning) {
    return { ok: false, error: 'Finish the current scan before ending the sprint.' }
  }
  if (junkCleaner.isRunning()) {
    return { ok: false, error: 'A junk clean is running. Give it a moment.' }
  }
  if (!stagedSession) {
    return { ok: false, error: 'There is no staged sprint to finish.' }
  }

  const saved = stagedSession
  commitIsRunning = true
  await sessionStore.write({ ...saved, status: 'committing' })

  try {
    const results = []
    const successes = new Set()
    let deleted = 0
    let bytes = 0

    const pending = []
    for (let position = 0; position < saved.decisions.length; position += 1) {
      if (saved.decisions[position] !== 'trash') continue
      const file = saved.queue[position]
      if (file) pending.push(file)
    }

    for (const file of pending) {
      const kind = file.isFolder ? 'folder' : 'file'
      const result = await discardScannedItem(file.path, kind)
      if (result.ok) {
        deleted += 1
        bytes += file.size
        successes.add(file.path)
      }
      results.push({
        path: file.path,
        name: file.name,
        ok: result.ok,
        error: result.error,
      })
    }

    let archive = null
    const sizeByPath = new Map()
    for (let position = 0; position < saved.decisions.length; position += 1) {
      if (saved.decisions[position] !== 'trash') continue
      const file = saved.queue[position]
      if (file) sizeByPath.set(file.path, file.size)
    }

    if (sprint?.destination === 'zip' && sprint.archive) {
      archive = await finishArchive()

      const failedPaths = new Set((archive.failedItems || []).map((item) => item.path))
      for (const entry of results) {
        if (!entry.ok) continue
        if (!archive.ok) {
          entry.ok = false
          entry.error = archive.error || 'The archive could not be sealed.'
          successes.delete(entry.path)
        } else if (failedPaths.has(entry.path)) {
          entry.ok = false
          entry.error = 'The original could not be removed after the archive was sealed.'
          successes.delete(entry.path)
        }
      }
      deleted = archive.ok ? (archive.deleted || 0) : 0
    }

    bytes = results.reduce(
      (total, entry) => (entry.ok ? total + (sizeByPath.get(entry.path) || 0) : total),
      0,
    )

    await recordCommittedReviews(saved, successes)
    await reviewMemory.flushAll()

    const failed = results.filter((entry) => !entry.ok).length
    await clearStoredSession()
    commitIsRunning = false

    return {
      ok: true,
      results,
      deleted,
      failed,
      bytes,
      archive,
    }
  } catch (error) {
    console.error('Sprint commit failed:', error)
    commitIsRunning = false
    // Keep the sprint resumable: nothing about the marks changed, and any
    // items that were already removed will simply fail re-validation on retry.
    if (stagedSession === saved) {
      await sessionStore.write({ ...saved, status: 'active' }).catch(() => {})
    }
    return { ok: false, error: 'The sprint could not be finished. Nothing else was removed.' }
  }
}

ipcMain.handle('session:save', async (_event, incoming) => {
  if (!incoming || typeof incoming !== 'object') return false
  if (!sprint || !Array.isArray(incoming.queue) || incoming.queue.length === 0) return false

  const queue = sessionStore.queueFromSaved(incoming.queue)
  const authorized = authorizedEntries(queue)
  if (authorized.length !== queue.length) return false

  const decisions = sessionStore.normalizeSavedDecisions(incoming.decisions, queue.length)
  const index = Math.max(0, Math.min(queue.length, Math.round(Number(incoming.index) || 0)))
  const saved = {
    version: 1,
    status: 'active',
    savedAt: Date.now(),
    startedAt: Number(incoming.startedAt) || Date.now(),
    queue,
    index,
    decisions,
    meta: incoming.meta || null,
    settings: incoming.settings || {},
    roots: allowedRoots.slice(),
    authorized,
  }

  stagedSession = saved
  await sessionStore.write(saved)
  return true
})

ipcMain.handle('session:load', async () => {
  const saved = await loadSavedSession()
  if (!saved) return { exists: false }

  hydrateSession(saved)
  const { roots, authorized, status, ...session } = saved
  return { exists: true, session }
})

ipcMain.handle('session:clear', async () => {
  await clearStoredSession()
  return true
})

ipcMain.handle('session:commit', async () => {
  try {
    return await commitStagedSession()
  } catch (error) {
    console.error('Sprint commit crashed:', error)
    return { ok: false, error: 'The sprint could not be finished. Nothing else was removed.' }
  }
})


ipcMain.handle('file:thumbnail', async (_event, filePath) => {
  if (typeof filePath !== 'string' || !scannedMeta.has(filePath)) return null
  if (thumbnailCache.has(filePath)) return thumbnailCache.get(filePath)

  try {
    const image = await nativeImage.createThumbnailFromPath(filePath, {
      width: 760,
      height: 560,
    })
    if (!image || image.isEmpty()) return null

    const jpeg = image.toJPEG(82)
    if (!jpeg || jpeg.length === 0) return null

    const dataUrl = `data:image/jpeg;base64,${jpeg.toString('base64')}`
    thumbnailCache.set(filePath, dataUrl)
    if (thumbnailCache.size > 120) {
      const oldest = thumbnailCache.keys().next().value
      if (oldest) thumbnailCache.delete(oldest)
    }
    return dataUrl
  } catch {
    thumbnailCache.set(filePath, null)
    return null
  }
})

ipcMain.handle('file:reveal', async (_event, filePath) => {
  if (typeof filePath !== 'string') return { ok: false }

  try {
    const stats = await fsp.lstat(filePath)
    if (!stats.isFile() && !stats.isDirectory()) return { ok: false }
    shell.showItemInFolder(filePath)
    return { ok: true }
  } catch {
    return { ok: false }
  }
})

ipcMain.handle('review:record', async (_event, entry) => {
  try {
    return await reviewMemory.record(entry)
  } catch {
    return false
  }
})

ipcMain.handle('cleanup:scan', () => junkCleaner.scan())

ipcMain.handle('cleanup:run', (_event, groups) => junkCleaner.run(groups))

ipcMain.handle('cleanup:reveal', (_event, targetPath) => junkCleaner.reveal(targetPath))

/* ------------------------------------------------------------------ */
/* Window                                                              */
/* ------------------------------------------------------------------ */

const TITLEBAR_HEIGHT = 44
const HEX_COLOR = /^#[0-9a-f]{6}$/i

// The renderer owns theme and zoom (they are persisted in localStorage), so
// this is only the mirror the OS needs: the window background and, on Windows,
// the colours of the caption buttons it draws over our title bar.
const viewState = {
  zoom: 1,
  background: '#161513',
  symbol: '#efe9de',
}

function applyWindowChrome() {
  if (!mainWindow || mainWindow.isDestroyed()) return

  mainWindow.setBackgroundColor(viewState.background)

  if (process.platform !== 'win32') return

  // The caption buttons are not part of the page, so they do not scale with
  // the zoom factor. Match their height to the scaled title bar instead.
  mainWindow.setTitleBarOverlay({
    color: viewState.background,
    symbolColor: viewState.symbol,
    height: Math.round(TITLEBAR_HEIGHT * viewState.zoom),
  })
}

function isTrustedSender(event) {
  return Boolean(mainWindow) && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents
}

ipcMain.on('view:zoom', (event, factor) => {
  if (!isTrustedSender(event) || typeof factor !== 'number' || !Number.isFinite(factor)) return
  viewState.zoom = Math.min(1.6, Math.max(0.8, factor))
  event.sender.setZoomFactor(viewState.zoom)
  applyWindowChrome()
})

ipcMain.on('view:theme', (event, colors) => {
  if (!isTrustedSender(event) || !colors || typeof colors !== 'object') return
  const { background, symbol } = colors
  if (!HEX_COLOR.test(background) || !HEX_COLOR.test(symbol)) return
  viewState.background = background
  viewState.symbol = symbol
  applyWindowChrome()
})

function createWindow() {
  const isWindows = process.platform === 'win32'

  mainWindow = new BrowserWindow({
    width: 1240,
    height: 840,
    minWidth: 1040,
    minHeight: 700,
    show: false,
    backgroundColor: '#12110f',
    autoHideMenuBar: true,
    title: 'SwipeClean',
    ...(isWindows
      ? {
          titleBarStyle: 'hidden',
          titleBarOverlay: {
            color: '#161513',
            symbolColor: '#efe9de',
            height: 44,
          },
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  })

  mainWindow.once('ready-to-show', () => mainWindow.show())

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault())

  if (DEV_URL) {
    mainWindow.loadURL(DEV_URL)
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

let quitting = false

app.on('before-quit', (event) => {
  if (quitting) return
  if (sprint?.archive || commitIsRunning) {
    event.preventDefault()
    quitting = true
    void (async () => {
      try {
        await finishArchive()
      } finally {
        await sessionStore.wait()
        await reviewMemory.flushAll().catch(() => {})
        app.quit()
      }
    })()
  }
})

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.swipeclean.app')
    app.setName('SwipeClean')
    nativeTheme.themeSource = 'dark'
    Menu.setApplicationMenu(null)
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
