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
const crypto = require('node:crypto')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const archiver = require('archiver')
const cleanup = require('./cleanup.cjs')

const execFileAsync = promisify(execFile)

const DEV_URL = process.env.VITE_DEV_SERVER_URL
const MAX_FOLDERS = 12
const MAX_FILES = 40_000
const MAX_DIRS = 20_000
const MAX_CANDIDATES = 300
const MAX_DEPTH = 12
const DAILY_GOAL = 10
const MAX_BUNDLE_FILES = 4_000
const REVIEW_FOLDER = '.swipeclean'
const REVIEW_FILE = 'reviewed.json'

let mainWindow = null
let activeScan = null
let scanIsRunning = false
let allowedRoots = []
let scannedMeta = new Map()
let folderMeta = new Map()
let thumbnailCache = new Map()
let sprint = null
let driveCache = { at: 0, drives: [] }
let cleanupState = null
let cleanupIsRunning = false
const CLEANUP_TTL_MS = 10 * 60 * 1000
let stagedSession = null
let sessionWriteChain = Promise.resolve()
let commitIsRunning = false
const reviewStores = new Map()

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
    'windows.old',
    'windowsapps',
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

  if (
    protectedNames.some((name) => {
      const base = path.join(driveRoot, name).toLowerCase()
      return lower === base || lower.startsWith(`${base}${path.sep}`)
    })
  ) {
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
  'windows.old',
  'windowsapps',
  'winsxs',
  'program files',
  'program files (x86)',
  'programdata',
  '$recycle.bin',
  'system volume information',
  'recovery',
  'perflogs',
  'msocache',
  'all users',
  'default user',
  'default',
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
  '.swipeclean',
  'swipeclean archive',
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

const FILTERABLE_CATEGORIES = new Set(Object.keys(CATEGORY_EXTENSIONS))

const CATEGORY_LABELS = {
  image: 'Photo',
  video: 'Video',
  audio: 'Audio',
  document: 'Document',
  archive: 'Archive',
  installer: 'Installer',
  code: 'Project file',
  folder: 'Folder pack',
  other: 'File',
}

function categoryForExtension(extension) {
  for (const [category, extensions] of Object.entries(CATEGORY_EXTENSIONS)) {
    if (extensions.has(extension)) return category
  }
  return 'other'
}

function formatBytesMain(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** exponent
  const decimals = exponent === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(decimals).replace(/\.0+$/, '')} ${units[exponent]}`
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

function folderScore({ size, ageDays, partial }) {
  const sizeMb = size / (1024 * 1024)
  let score = 44
  score += Math.min(36, Math.log2(sizeMb + 1) * 6)
  score += Math.min(26, Math.max(0, ageDays - 14) / 36)
  if (partial) score += 6
  return Math.round(score)
}

const BUNDLE_MARKER_PATTERN =
  /^(steam_api(64)?\.dll|steam_appid\.txt|unityplayer\.dll|.*\.(pak|assets|bundle|vpk|bank|uasset|umap))$/i
const BUNDLE_NAME_PATTERN =
  /^(steam|steamapps|epic games|gog games|riot games|battle\.net|minecraft|roblox|games?|game data|saves?|mods|shadercache|common)$/i

function looksLikeBundle(dirPath, entries, depth) {
  if (depth < 1) return false

  const files = entries.filter((entry) => entry.isFile() && !entry.isSymbolicLink())
  const dirs = entries.filter(
    (entry) =>
      entry.isDirectory() &&
      !entry.isSymbolicLink() &&
      !shouldSkipDirectory(entry.name, depth + 1),
  )
  const fileNames = files.map((entry) => entry.name.toLowerCase())
  const dirNames = dirs.map((entry) => entry.name.toLowerCase())
  const folderName = path.basename(dirPath).toLowerCase()

  const hasMarker = fileNames.some((name) => BUNDLE_MARKER_PATTERN.test(name))
  const hasExecutable = fileNames.some((name) => /\.(exe|dll)$/.test(name))
  const hasContentDir = dirNames.some((name) =>
    /(_data|data|content|bin|engine|assets|game|levels|paks)$/.test(name),
  )

  // Keep pack detection conservative so ordinary photo, document, or music
  // folders are never swallowed into an all-or-nothing card.
  return (
    BUNDLE_NAME_PATTERN.test(folderName) ||
    hasMarker ||
    (hasExecutable && (hasContentDir || files.length >= 8)) ||
    (hasExecutable && dirs.length >= 6)
  )
}

async function summarizeFolder(dirPath) {
  const rootStats = await fsp.lstat(dirPath).catch(() => null)
  let size = 0
  let fileCount = 0
  let dirCount = 0
  let partial = false
  const stack = [dirPath]

  while (stack.length > 0) {
    if (fileCount >= MAX_BUNDLE_FILES) {
      partial = true
      break
    }

    const current = stack.pop()
    let entries
    try {
      entries = await fsp.readdir(current, { withFileTypes: true })
    } catch {
      continue
    }
    dirCount += 1

    for (const entry of entries) {
      if (fileCount >= MAX_BUNDLE_FILES) {
        partial = true
        break
      }
      if (entry.isSymbolicLink()) continue
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        stack.push(full)
        continue
      }
      if (entry.isFile()) {
        try {
          const stats = await fsp.lstat(full)
          size += stats.size
          fileCount += 1
        } catch {
          // A file vanished mid-measure. Keep the rest of the pack.
        }
      }
    }
  }

  return {
    size,
    fileCount,
    dirCount,
    partial,
    modifiedAt: rootStats ? rootStats.mtimeMs : Date.now(),
  }
}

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
/* Review memory                                                       */
/* ------------------------------------------------------------------ */

function reviewStorePath(root) {
  if (isDriveRoot(root)) {
    const key = crypto.createHash('sha1').update(root.toLowerCase()).digest('hex').slice(0, 16)
    return path.join(app.getPath('userData'), 'reviewed', `${key}.json`)
  }
  return path.join(root, REVIEW_FOLDER, REVIEW_FILE)
}

async function loadReviewStore(root) {
  const storePath = reviewStorePath(root)
  const existing = reviewStores.get(storePath)
  if (existing) return existing

  let files = {}
  try {
    const raw = await fsp.readFile(storePath, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && parsed.files && typeof parsed.files === 'object') {
      files = parsed.files
    }
  } catch {
    // No memory yet for this root.
  }

  const store = {
    path: storePath,
    entries: new Map(Object.entries(files)),
  }
  reviewStores.set(storePath, store)
  return store
}

async function flushReviewStore(store) {
  try {
    await fsp.mkdir(path.dirname(store.path), { recursive: true })
    const payload = JSON.stringify(
      {
        version: 1,
        updatedAt: new Date().toISOString(),
        files: Object.fromEntries(store.entries),
      },
      null,
      0,
    )
    const tempPath = `${store.path}.tmp`
    await fsp.writeFile(tempPath, payload, 'utf8')
    await fsp.rename(tempPath, store.path)
  } catch (error) {
    console.warn('Could not save review memory:', error.message)
  }
}

async function recordReview(entry) {
  if (!entry || typeof entry.path !== 'string') return false
  const root = rootForPath(entry.path)
  if (!root) return false

  const size = Number(entry.size)
  const modifiedAt = Number(entry.modifiedAt)
  const kind = entry.kind === 'folder' ? 'folder' : 'file'
  const decision = entry.decision === 'trash' ? 'trash' : 'keep'
  if (!Number.isFinite(size) || !Number.isFinite(modifiedAt)) return false

  const store = await loadReviewStore(root)
  store.entries.set(entry.path.toLowerCase(), {
    size,
    modifiedAt,
    decision,
    kind,
    fileCount: Number.isFinite(Number(entry.fileCount)) ? Number(entry.fileCount) : undefined,
    reviewedAt: new Date().toISOString(),
  })
  // Write straight away: review memory is tiny, and a crash must not forget
  // what the user already judged.
  await flushReviewStore(store)
  return true
}

function isFileReviewed(reviewMap, filePath, stats) {
  const remembered = reviewMap.get(filePath.toLowerCase())
  if (!remembered || remembered.kind !== 'file') return false
  return remembered.size === stats.size && Math.abs(remembered.modifiedAt - stats.mtimeMs) <= 5
}

function isFolderReviewed(reviewMap, folderPath, summary) {
  const remembered = reviewMap.get(folderPath.toLowerCase())
  if (!remembered || remembered.kind !== 'folder') return false
  return (
    remembered.fileCount === summary.fileCount &&
    Math.abs(remembered.size - summary.size) <= 1024 &&
    Math.abs((remembered.modifiedAt || 0) - summary.modifiedAt) <= 5000
  )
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

function normalizeFilters(rawFilters) {
  const categories = Array.isArray(rawFilters?.categories)
    ? [...new Set(rawFilters.categories.filter((item) => FILTERABLE_CATEGORIES.has(item)))]
    : []
  const minBytes = Number.isFinite(Number(rawFilters?.minBytes))
    ? Math.max(0, Number(rawFilters.minBytes))
    : 0
  const olderThanDays = Number.isFinite(Number(rawFilters?.olderThanDays))
    ? Math.max(0, Number(rawFilters.olderThanDays))
    : 0
  return { categories, minBytes, olderThanDays }
}

const SORT_MODES = new Set(['best', 'largest', 'oldest', 'newest', 'name'])

function normalizeSort(value) {
  return SORT_MODES.has(value) ? value : 'best'
}

function candidateComparator(sortBy) {
  const byName = (a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) ||
    b.size - a.size

  if (sortBy === 'largest') {
    return (a, b) => b.size - a.size || b.score - a.score || byName(a, b)
  }
  if (sortBy === 'oldest') {
    return (a, b) => a.modifiedAt - b.modifiedAt || b.size - a.size
  }
  if (sortBy === 'newest') {
    return (a, b) => b.modifiedAt - a.modifiedAt || b.size - a.size
  }
  if (sortBy === 'name') {
    return byName
  }
  return (a, b) => b.score - a.score || b.size - a.size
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
    const store = await loadReviewStore(root)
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
        if (reviewMap && isFolderReviewed(reviewMap, current.dir, summary)) {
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
            if (reviewMap && isFileReviewed(reviewMap, filePath, stats)) {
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
            `${formatBytesMain(summary.size)} together`,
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
  if (cleanupIsRunning) {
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

function sessionFilePath() {
  return path.join(app.getPath('userData'), 'active-session.json')
}

function normalizeSavedQueue(rawQueue) {
  if (!Array.isArray(rawQueue)) return []
  return rawQueue.filter(
    (file) =>
      file &&
      typeof file === 'object' &&
      typeof file.path === 'string' &&
      typeof file.name === 'string' &&
      Number.isFinite(Number(file.size)) &&
      Number.isFinite(Number(file.modifiedAt)),
  )
}

function normalizeSavedDecisions(rawDecisions, length) {
  if (!Array.isArray(rawDecisions)) return []
  return rawDecisions
    .slice(0, length)
    .map((decision) => (decision === 'trash' ? 'trash' : decision === 'keep' ? 'keep' : null))
}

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

function queueFromSaved(rawQueue) {
  return normalizeSavedQueue(rawQueue).map((file) => ({
    ...file,
    isFolder: Boolean(file.isFolder),
  }))
}

function writeSessionFile(payload) {
  const filePath = sessionFilePath()
  sessionWriteChain = sessionWriteChain
    .catch(() => {})
    .then(async () => {
      try {
        await fsp.mkdir(path.dirname(filePath), { recursive: true })
        const tempPath = `${filePath}.tmp`
        await fsp.writeFile(tempPath, JSON.stringify(payload), 'utf8')
        await fsp.rename(tempPath, filePath)
      } catch (error) {
        console.error('Could not persist the sprint session:', error)
      }
    })
  return sessionWriteChain
}

async function loadSavedSession() {
  try {
    const raw = await fsp.readFile(sessionFilePath(), 'utf8')
    if (raw.length > 4 * 1024 * 1024) throw new Error('Session file is too large.')
    const parsed = JSON.parse(raw)
    if (!parsed || parsed.version !== 1) throw new Error('Unknown session format.')

    // A previous run quit while committing. Decisions are no longer reliable.
    if (parsed.status === 'committing') {
      await clearStoredSession()
      return null
    }

    const queue = queueFromSaved(parsed.queue)
    if (queue.length === 0) return null

    const decisions = normalizeSavedDecisions(parsed.decisions, queue.length)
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
  await sessionWriteChain.catch(() => {})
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
    await fsp.rm(sessionFilePath(), { force: true })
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
      await recordReview({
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
  if (cleanupIsRunning) {
    return { ok: false, error: 'A junk clean is running. Give it a moment.' }
  }
  if (!stagedSession) {
    return { ok: false, error: 'There is no staged sprint to finish.' }
  }

  const saved = stagedSession
  commitIsRunning = true
  await writeSessionFile({ ...saved, status: 'committing' })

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
    await Promise.all([...reviewStores.values()].map((store) => flushReviewStore(store)))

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
      await writeSessionFile({ ...saved, status: 'active' }).catch(() => {})
    }
    return { ok: false, error: 'The sprint could not be finished. Nothing else was removed.' }
  }
}

ipcMain.handle('session:save', async (_event, incoming) => {
  if (!incoming || typeof incoming !== 'object') return false
  if (!sprint || !Array.isArray(incoming.queue) || incoming.queue.length === 0) return false

  const queue = queueFromSaved(incoming.queue)
  const authorized = authorizedEntries(queue)
  if (authorized.length !== queue.length) return false

  const decisions = normalizeSavedDecisions(incoming.decisions, queue.length)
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
  await writeSessionFile(saved)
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
    return await recordReview(entry)
  } catch {
    return false
  }
})

ipcMain.handle('cleanup:scan', async () => {
  if (scanIsRunning) {
    return { ok: false, error: 'Finish the current sweep before cleaning junk.' }
  }
  if (commitIsRunning) {
    return { ok: false, error: 'Finish the sprint first.' }
  }
  if (cleanupIsRunning) {
    return { ok: false, error: 'A junk scan is already running.' }
  }

  cleanupIsRunning = true
  try {
    const targets = await cleanup.discoverTargets()
    const result = await cleanup.scanTargets(targets)

    const targetsByGroup = new Map()
    for (const target of targets) {
      try {
        const stats = await fsp.stat(target.path)
        if (!stats.isDirectory()) continue
      } catch {
        continue
      }
      const bucket = targetsByGroup.get(target.id) || []
      bucket.push(target.path)
      targetsByGroup.set(target.id, bucket)
    }

    const samplesByGroup = new Map()
    for (const candidate of result.candidates) {
      const bucket = samplesByGroup.get(candidate.group) || []
      if (bucket.length < 8) {
        bucket.push({ path: candidate.path, size: candidate.size })
        samplesByGroup.set(candidate.group, bucket)
      }
    }

    const groups = result.groups.map((group) => ({
      ...group,
      targets: targetsByGroup.get(group.id) || [],
      samples: samplesByGroup.get(group.id) || [],
    }))

    cleanupState = { candidates: result.candidates, scannedAt: Date.now() }
    return {
      ok: true,
      files: result.files,
      bytes: result.bytes,
      groups,
      truncated: result.truncated,
      targets: result.targetCount,
    }
  } catch (error) {
    console.error('Junk scan failed:', error)
    return { ok: false, error: 'The junk scan hit a problem. Nothing was deleted.' }
  } finally {
    cleanupIsRunning = false
  }
})

ipcMain.handle('cleanup:run', async (_event, groups) => {
  if (scanIsRunning) {
    return { ok: false, error: 'Finish the current sweep before cleaning junk.' }
  }
  if (commitIsRunning) {
    return { ok: false, error: 'Finish the sprint first.' }
  }
  if (cleanupIsRunning) {
    return { ok: false, error: 'A junk clean is already running.' }
  }

  cleanupIsRunning = true
  try {
    const state = cleanupState
    cleanupState = null

    if (!state) {
      return { ok: false, error: 'Run a fresh junk scan first.' }
    }
    if (Date.now() - state.scannedAt > CLEANUP_TTL_MS) {
      return { ok: false, error: 'That junk scan is stale. Check again before cleaning.' }
    }

    let candidates = state.candidates
    if (Array.isArray(groups)) {
      const ids = new Set(groups.filter((id) => typeof id === 'string'))
      candidates = candidates.filter((candidate) => ids.has(candidate.group))
    }
    if (candidates.length === 0) {
      return { ok: false, error: 'Select at least one group to clean.' }
    }

    const result = await cleanup.deleteCandidates(candidates)
    return { ok: true, ...result }
  } catch (error) {
    console.error('Junk clean failed:', error)
    return { ok: false, error: 'The clean hit a problem. Some files may remain.' }
  } finally {
    cleanupIsRunning = false
  }
})

ipcMain.handle('cleanup:reveal', async (_event, targetPath) => {
  if (typeof targetPath !== 'string' || targetPath.length === 0) return { ok: false }

  try {
    const stats = await fsp.stat(targetPath)
    if (stats.isDirectory()) {
      const error = await shell.openPath(targetPath)
      return { ok: !error }
    }
    shell.showItemInFolder(targetPath)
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
        await sessionWriteChain.catch(() => {})
        await Promise.all(
          [...reviewStores.values()].map((store) => flushReviewStore(store)),
        ).catch(() => {})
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
