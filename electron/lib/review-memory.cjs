const path = require('node:path')
const crypto = require('node:crypto')
const fsp = require('node:fs/promises')

const REVIEW_FOLDER = '.swipeclean'
const REVIEW_FILE = 'reviewed.json'

// Filesystems round timestamps, and folder totals shift by a few bytes when
// Windows touches metadata, so the match is deliberately approximate.
const FILE_MTIME_TOLERANCE_MS = 5
const FOLDER_SIZE_TOLERANCE = 1024
const FOLDER_MTIME_TOLERANCE_MS = 5000

/**
 * Remembers which files and folder packs the user already judged, so a later
 * scan does not show the same cards again.
 *
 * Memory is keyed by file size + mtime, so an edited file is offered again.
 * Drive-level sweeps cannot write into the drive root, so their memory is
 * stored per drive in the app's userData directory.
 */
function createReviewMemory({ getUserDataPath, resolveRoot }) {
  const stores = new Map()

  function storePath(root) {
    if (path.parse(root).root === root) {
      const key = crypto
        .createHash('sha1')
        .update(root.toLowerCase())
        .digest('hex')
        .slice(0, 16)
      return path.join(getUserDataPath(), 'reviewed', `${key}.json`)
    }
    return path.join(root, REVIEW_FOLDER, REVIEW_FILE)
  }

  async function load(root) {
    const filePath = storePath(root)
    const existing = stores.get(filePath)
    if (existing) return existing

    let files = {}
    try {
      const raw = await fsp.readFile(filePath, 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && parsed.files && typeof parsed.files === 'object') {
        files = parsed.files
      }
    } catch {
      // No memory yet for this root.
    }

    const store = { path: filePath, entries: new Map(Object.entries(files)) }
    stores.set(filePath, store)
    return store
  }

  async function flush(store) {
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

  async function record(entry) {
    if (!entry || typeof entry.path !== 'string') return false
    const root = resolveRoot(entry.path)
    if (!root) return false

    const size = Number(entry.size)
    const modifiedAt = Number(entry.modifiedAt)
    const kind = entry.kind === 'folder' ? 'folder' : 'file'
    const decision = entry.decision === 'trash' ? 'trash' : 'keep'
    if (!Number.isFinite(size) || !Number.isFinite(modifiedAt)) return false

    const store = await load(root)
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
    await flush(store)
    return true
  }

  function isFileReviewed(reviewMap, filePath, stats) {
    const remembered = reviewMap.get(filePath.toLowerCase())
    if (!remembered || remembered.kind !== 'file') return false
    return (
      remembered.size === stats.size &&
      Math.abs(remembered.modifiedAt - stats.mtimeMs) <= FILE_MTIME_TOLERANCE_MS
    )
  }

  function isFolderReviewed(reviewMap, folderPath, summary) {
    const remembered = reviewMap.get(folderPath.toLowerCase())
    if (!remembered || remembered.kind !== 'folder') return false
    return (
      remembered.fileCount === summary.fileCount &&
      Math.abs(remembered.size - summary.size) <= FOLDER_SIZE_TOLERANCE &&
      Math.abs((remembered.modifiedAt || 0) - summary.modifiedAt) <= FOLDER_MTIME_TOLERANCE_MS
    )
  }

  function flushAll() {
    return Promise.all([...stores.values()].map((store) => flush(store)))
  }

  return { load, record, isFileReviewed, isFolderReviewed, flushAll, storePath }
}

module.exports = { createReviewMemory, REVIEW_FOLDER, REVIEW_FILE }
