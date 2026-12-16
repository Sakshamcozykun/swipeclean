const path = require('node:path')
const { shouldSkipDirectory } = require('./paths.cjs')

// Extensions that are almost always safe to discard. Used for scoring and for
// the "why this card" reasons shown in the UI.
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

const SORT_MODES = new Set(['best', 'largest', 'oldest', 'newest', 'name'])

const BUNDLE_MARKER_PATTERN =
  /^(steam_api(64)?\.dll|steam_appid\.txt|unityplayer\.dll|.*\.(pak|assets|bundle|vpk|bank|uasset|umap))$/i
const BUNDLE_NAME_PATTERN =
  /^(steam|steamapps|epic games|gog games|riot games|battle\.net|minecraft|roblox|games?|game data|saves?|mods|shadercache|common)$/i

function categoryForExtension(extension) {
  for (const [category, extensions] of Object.entries(CATEGORY_EXTENSIONS)) {
    if (extensions.has(extension)) return category
  }
  return 'other'
}

// The renderer has its own copy of this in src/lib/format.ts; this one runs in
// the main process where the renderer bundle is not available.
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** exponent
  const decimals = exponent === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(decimals).replace(/\.0+$/, '')} ${units[exponent]}`
}

/**
 * Short, human-readable reasons for showing a card. At most three, most
 * specific first.
 */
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

/** Orders cards so the most likely junk appears first. */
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

/**
 * Decides whether a directory is an install/game pack that should be offered
 * as one all-or-nothing card instead of thousands of individual files.
 */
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

module.exports = {
  JUNK_EXTENSIONS,
  CATEGORY_EXTENSIONS,
  CATEGORY_LABELS,
  FILTERABLE_CATEGORIES,
  SORT_MODES,
  categoryForExtension,
  formatBytes,
  buildReasons,
  clutterScore,
  folderScore,
  looksLikeBundle,
  normalizeFilters,
  normalizeSort,
  candidateComparator,
}
