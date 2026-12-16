const os = require('node:os')
const path = require('node:path')

// Folders that are never descended into, plus noise that only slows a scan
// down. Checked against lower-cased entry names.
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

const PROTECTED_SYSTEM_FOLDERS = [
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

/**
 * True when `candidate` is a strict descendant of `root`. Paths are compared
 * with path.relative so drive letters and separators are handled by Node.
 */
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

/**
 * Rejects locations where a bug (or a very confused click) could remove
 * system files. Deeper, user-owned folders below these roots stay allowed.
 */
function isProtectedRoot(folderPath) {
  const resolved = path.resolve(folderPath)
  if (isDriveRoot(resolved)) return true

  const lower = resolved.toLowerCase()
  const driveRoot = path.parse(resolved).root
  if (
    PROTECTED_SYSTEM_FOLDERS.some((name) => {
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

module.exports = {
  isPathInside,
  isDriveRoot,
  isProtectedRoot,
  shouldSkipDirectory,
  shouldSkipFile,
  SKIP_DIR_NAMES,
  SKIP_FILE_NAMES,
}
