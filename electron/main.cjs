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

const DEV_URL = process.env.VITE_DEV_SERVER_URL
const MAX_FOLDERS = 12
const MAX_FILES = 40_000
const MAX_CANDIDATES = 300
const MAX_DEPTH = 12
const DAILY_GOAL = 10

let mainWindow = null
let activeScan = null
let scanIsRunning = false
let allowedRoots = []
let scannedMeta = new Map()
let thumbnailCache = new Map()

/* ------------------------------------------------------------------ */
/* Small utilities                                                     */
/* ------------------------------------------------------------------ */

function isPathInside(root, candidate) {
  const relative = path.relative(root, candidate)
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  )
}

function isDriveRoot(folderPath) {
  return path.parse(folderPath).root === folderPath
}

function isProtectedRoot(folderPath) {
  const resolved = path.resolve(folderPath)
  if (isDriveRoot(resolved)) return true

  const lower = resolved.toLowerCase()
  const driveRoot = path.parse(resolved).root
  const protectedNames = [
    'windows',
    'program files',
    'program files (x86)',
    'programdata',
    '$recycle.bin',
    'system volume information',
    'recovery',
    'perflogs',
    'boot',
    '$windows.~bt',
    '$windows.~ws',
    '$sysreset',
    '$winreagent',
  ]

  if (protectedNames.some((name) => {
    const base = path.join(driveRoot, name).toLowerCase()
    return lower === base || lower.startsWith(`${base}${path.sep}`)
  })) {
    return true
  }

  // The root Users directory is too broad to scan safely, but individual
  // profiles such as C:\Users\Alex are allowed.
  const usersRoot = path.join(path.parse(os.homedir()).root, 'Users').toLowerCase()
  if (lower === usersRoot) return true

  // AppData is full of live application state. A deeper folder such as
  // AppData\Local\Temp is allowed, but its broad parents are not.
  const appData = path.join(os.homedir(), 'AppData').toLowerCase()
  if (lower === appData) return true
  if (lower === path.join(appData, 'local')) return true
  if (lower === path.join(appData, 'locallow')) return true
  if (lower === path.join(appData, 'roaming')) return true

  return false
}

const SKIP_DIR_NAMES = new Set([
  'node_modules',
  'windows',
  'program files',
  'program files (x86)',
  'programdata',
  '$recycle.bin',
  'system volume information',
  'recovery',
  'perflogs',
  'appdata',
  'application data',
  'cookies',
  'local settings',
  'nethood',
  'printhood',
  'recent',
  'sendto',
  'start menu',
  'templates',
  'onedrive',
  '.git',
  '.svn',
  '.hg',
  '.ssh',
  '.gnupg',
  '.config',
  '.local',
  '.cache',
  '.npm',
  '.nuget',
  '.dotnet',
  '.vscode',
  '.vscode-shared',
  '.ollama',
  '.expo',
  '.gradle',
  '.m2',
  '.android',
  '.conda',
  '.cursor',
  '.claude',
  '.codex',
  '.cline',
  '.copilot',
  '.ipynb_checkpoints',
])

const SKIP_FILE_NAMES = new Set([
  'desktop.ini',
  'thumbs.db',
  'ntuser.dat',
  'ntuser.ini',
  'pagefile.sys',
  'hiberfil.sys',
  'swapfile.sys',
  'bootmgr',
  'bootnxt',
  'iconcache.db',
  'dumpstack.log.tmp',
])

function shouldSkipDirectory(name, depth) {
  if (depth <= 0) return false
  const lower = name.toLowerCase()
  if (SKIP_DIR_NAMES.has(lower)) return true
  if (lower.startsWith('.')) return true
  if (lower.startsWith('$')) return true
  if (lower.endsWith('.tmp')) return true
  return false
}

function shouldSkipFile(name) {
  const lower = name.toLowerCase()
  if (lower.startsWith('.')) return true
  if (lower.startsWith('~$')) return true
  if (lower.startsWith('ntuser.dat')) return true
  return SKIP_FILE_NAMES.has(lower)
}

const JUNK_EXTENSIONS = new Set([
  'tmp',
  'temp',
  'log',
  'bak',
  'backup',
  'old',
  'orig',
  'crdownload',
  'part',
  'partial',
  'dmp',
  'mdmp',
  'cache',
  'chk',
  'download',
])

const CATEGORY_EXTENSIONS = {
  image: new Set([
    'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'heic', 'heif',
    'avif', 'svg', 'raw', 'cr2', 'nef', 'arw', 'dng', 'psd', 'ico',
  ]),
  video: new Set([
    'mp4', 'mov', 'mkv', 'avi', 'wmv', 'webm', 'm4v', 'flv', 'mpg', 'mpeg', '3gp',
  ]),
  audio: new Set([
    'mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'wma', 'opus', 'aiff', 'mid', 'midi',
  ]),
  document: new Set([
    'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'md',
    'csv', 'epub', 'odt', 'ods', 'odp', 'pages', 'numbers', 'key',
  ]),
  archive: new Set([
    'zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso', 'cab', 'tgz',
  ]),
  installer: new Set(['exe', 'msi', 'msix', 'appx', 'appxbundle', 'msixbundle']),
  code: new Set([
    'js', 'jsx', 'ts', 'tsx', 'json', 'html', 'css', 'scss', 'py', 'rb', 'go',
    'rs', 'java', 'c', 'cpp', 'h', 'hpp', 'cs', 'php', 'sql', 'yml', 'yaml',
    'toml', 'xml', 'sh', 'ps1', 'bat',
  ]),
}

const CATEGORY_LABELS = {
  image: 'Photo',
  video: 'Video',
  audio: 'Audio',
  document: 'Document',
  archive: 'Archive',
  installer: 'Installer',
  code: 'Project file',
  other: 'File',
}

function categoryForExtension(extension) {
  for (const [category, extensions] of Object.entries(CATEGORY_EXTENSIONS)) {
    if (extensions.has(extension)) return category
  }
  return 'other'
}

function buildReasons({ size, ageDays, extension, category, filePath, duplicateCount }) {
  const reasons = []
  const lowerPath = filePath.toLowerCase()

  if (duplicateCount > 1) reasons.push(`Possible duplicate ×${duplicateCount}`)
  if (JUNK_EXTENSIONS.has(extension)) reasons.push('Temp / cache')
  if (category === 'installer') reasons.push('Installer')
  else if (category === 'archive') reasons.push('Archive')
  if (/[\\/]downloads[\\/]/.test(lowerPath)) reasons.push('In Downloads')
  if (ageDays >= 730) reasons.push('Untouched 2+ yrs')
  else if (ageDays >= 365) reasons.push('Untouched 1+ yr')
  if (size >= 1024 ** 3) reasons.push('1 GB+ file')
  else if (size >= 100 * 1024 ** 2) reasons.push('Large file')
  if (/screenshot|screen[ _-]?shot|snip|sharex|capture/i.test(path.basename(filePath)) && ageDays >= 30) {
    reasons.push('Old screenshot')
  }

  if (reasons.length === 0) reasons.push(CATEGORY_LABELS[category] || 'File')
  return [...new Set(reasons)].slice(0, 3)
}

function clutterScore({ size, ageDays, extension, category, filePath, duplicateCount }) {
  const sizeMb = size / (1024 * 1024)
  let score = 0

  score += Math.min(42, Math.log2(sizeMb + 1) * 7)
  score += Math.min(38, Math.max(0, ageDays - 14) / 24)
  if (JUNK_EXTENSIONS.has(extension)) score += 60
  if (category === 'installer') score += 34
  if (category === 'archive') score += 8
  if (duplicateCount > 1) score += 30
  if (/[\\/]downloads[\\/]/.test(filePath.toLowerCase())) score += 16
  if (/screenshot|screen[ _-]?shot|snip|sharex|capture/i.test(path.basename(filePath)) && ageDays >= 30) {
    score += 10
  }

  return Math.round(score)
}

function sendProgress(event, payload) {
  if (!event.sender.isDestroyed()) {
    event.sender.send('scan:progress', payload)
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/* ------------------------------------------------------------------ */
/* Scanner                                                             */
/* ------------------------------------------------------------------ */

async function scanFolders(event, requestedFolders) {
  const startedAt = Date.now()
  const createdAt = new Date().toISOString()
  const roots = []
  const rejected = []
  const seen = new Set()

  for (const requested of requestedFolders.slice(0, MAX_FOLDERS)) {
    if (typeof requested !== 'string') continue
    const resolved = path.resolve(requested)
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
      roots.push(resolved)
    } catch {
      rejected.push({ path: resolved, reason: 'This folder could not be read.' })
    }
  }

  if (roots.length === 0) {
    return {
      ok: false,
      error: rejected[0]?.reason || 'Choose at least one readable folder.',
      rejected,
    }
  }

  allowedRoots = roots
  scannedMeta = new Map()
  thumbnailCache = new Map()
  activeScan = { cancelled: false }

  const files = []
  const stack = roots.map((root) => ({ dir: root, depth: 0, root }))
  let foldersScanned = 0
  let filesSkipped = 0
  let hitFileLimit = false
  let lastProgressAt = 0

  try {
    while (stack.length > 0) {
      if (activeScan.cancelled) break
      const current = stack.pop()
      let entries

      try {
        entries = await fsp.readdir(current.dir, { withFileTypes: true })
      } catch {
        continue
      }

      foldersScanned += 1
      entries.sort((a, b) => a.name.localeCompare(b.name))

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
            const stats = await fsp.lstat(filePath)
            if (!stats.isFile() || stats.isSymbolicLink()) return null

            const name = path.basename(filePath)
            const extension = path.extname(name).slice(1).toLowerCase()
            const category = categoryForExtension(extension)
            const ageDays = Math.max(0, (now - stats.mtimeMs) / 86_400_000)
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
      scanned: records.length,
      total: records.length,
      foldersScanned,
      skipped: filesSkipped,
    })

    // Give the sorting stage enough time to be seen. It also lets the UI
    // paint the final progress bar before the deck appears.
    await sleep(180)

    const candidates = records
      .map((record) => {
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
        }
      })
      .sort((a, b) => b.score - a.score || b.size - a.size)
      .slice(0, MAX_CANDIDATES)

    scannedMeta = new Map(
      candidates.map((file) => [file.path, { size: file.size, modifiedAt: file.modifiedAt }])
    )

    const potentialBytes = candidates.reduce((total, file) => total + file.size, 0)
    const candidateCountBeforeLimit = records.length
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
        scannedFiles: records.length,
        candidateCount: candidateCountBeforeLimit,
        shownCandidates: candidates.length,
        foldersScanned,
        skipped: filesSkipped,
        potentialBytes,
        roots,
        truncated: hitFileLimit || candidateCountBeforeLimit > MAX_CANDIDATES,
        elapsedMs: elapsed,
        createdAt,
        dailyGoal: DAILY_GOAL,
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

ipcMain.handle('scan:start', async (event, requestedFolders) => {
  if (scanIsRunning) {
    return { ok: false, error: 'A scan is already running.' }
  }
  if (!Array.isArray(requestedFolders) || requestedFolders.length === 0) {
    return { ok: false, error: 'Choose at least one folder first.' }
  }

  scanIsRunning = true
  try {
    return await scanFolders(
      event,
      requestedFolders.filter((item) => typeof item === 'string'),
    )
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

ipcMain.handle('file:trash', async (_event, filePath) => {
  if (typeof filePath !== 'string') {
    return { ok: false, error: 'Invalid file.' }
  }

  const meta = scannedMeta.get(filePath)
  if (!meta) {
    return { ok: false, error: 'This file is not part of the current sweep.' }
  }

  try {
    const stats = await fsp.lstat(filePath)
    if (!stats.isFile() || stats.isSymbolicLink()) {
      return { ok: false, error: 'That item is not a regular file.' }
    }
    if (stats.size !== meta.size || Math.abs(stats.mtimeMs - meta.modifiedAt) > 5) {
      return {
        ok: false,
        error: 'This file changed since the sweep began. Scan again to review it.',
      }
    }

    await shell.trashItem(filePath)
    scannedMeta.delete(filePath)
    thumbnailCache.delete(filePath)
    return { ok: true }
  } catch (error) {
    console.error('Unable to recycle file:', error)
    return {
      ok: false,
      error: 'Windows could not move this file to the Recycle Bin. It may be open or read-only.',
    }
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

  const inAllowedRoot = allowedRoots.some((root) => isPathInside(root, filePath))
  if (!inAllowedRoot) return { ok: false }

  try {
    const stats = await fsp.lstat(filePath)
    if (!stats.isFile()) return { ok: false }
    shell.showItemInFolder(filePath)
    return { ok: true }
  } catch {
    return { ok: false }
  }
})

/* ------------------------------------------------------------------ */
/* Window                                                              */
/* ------------------------------------------------------------------ */

function createWindow() {
  const isWindows = process.platform === 'win32'

  mainWindow = new BrowserWindow({
    width: 1240,
    height: 840,
    minWidth: 1040,
    minHeight: 700,
    show: false,
    backgroundColor: '#0b0c10',
    autoHideMenuBar: true,
    title: 'SwipeClean',
    ...(isWindows
      ? {
          titleBarStyle: 'hidden',
          titleBarOverlay: {
            color: '#0b0c10',
            symbolColor: '#f4f1e8',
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
