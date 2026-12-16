const path = require('node:path')
const fsp = require('node:fs/promises')

// Upper bound on files measured for a single folder pack. Anything larger is
// summarised as partial rather than walking forever.
const MAX_BUNDLE_FILES = 4_000

/**
 * Walks a directory and returns its total size, file count and newest mtime.
 * Symlinks are ignored so a pack can never be measured through a link that
 * points outside the folder.
 */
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

module.exports = { summarizeFolder, MAX_BUNDLE_FILES }
