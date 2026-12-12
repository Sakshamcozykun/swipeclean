const os = require('node:os')
const path = require('node:path')
const fsp = require('node:fs/promises')

const MAX_FILES = 20_000
const MAX_DEPTH = 12
const MIN_AGE_MS = 60 * 60 * 1000
const DELETE_CONCURRENCY = 24

const GROUP_LABELS = {
  temp: 'Temp files',
  browser: 'Browser cache',
  app: 'App & shader cache',
  reports: 'Crash & error reports',
  internet: 'Windows internet cache',
}

const SKIP_FILE_NAMES = new Set([
  'desktop.ini',
  'thumbs.db',
  'ntuser.dat',
  'ntuser.ini',
  'pagefile.sys',
  'hiberfil.sys',
  'swapfile.sys',
])

function localAppData() {
  return process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
}

function pushTarget(list, seen, id, targetPath) {
  if (typeof targetPath !== 'string' || targetPath.length === 0) return
  const resolved = path.resolve(targetPath)
  const key = resolved.toLowerCase()
  if (seen.has(key)) return
  seen.add(key)
  list.push({ id, path: resolved })
}

async function addChromiumProfileCaches(list, seen, userDataPath) {
  let entries
  try {
    entries = await fsp.readdir(userDataPath, { withFileTypes: true })
  } catch {
    return
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue
    const name = entry.name.toLowerCase()
    if (name !== 'default' && !/^profile \d+$/.test(name)) continue

    const profilePath = path.join(userDataPath, entry.name)
    pushTarget(list, seen, 'browser', path.join(profilePath, 'Cache', 'Cache_Data'))
    pushTarget(list, seen, 'browser', path.join(profilePath, 'Code Cache'))
    pushTarget(list, seen, 'browser', path.join(profilePath, 'GPUCache'))
  }
}

async function addFirefoxCaches(list, seen, profilesPath) {
  let entries
  try {
    entries = await fsp.readdir(profilesPath, { withFileTypes: true })
  } catch {
    return
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue
    pushTarget(list, seen, 'browser', path.join(profilesPath, entry.name, 'cache2'))
  }
}

async function discoverTargets() {
  const targetList = []
  const seen = new Set()
  const local = localAppData()

  // Windows and app temporary files. Locked files are skipped later.
  pushTarget(targetList, seen, 'temp', os.tmpdir())
  pushTarget(targetList, seen, 'temp', path.join(local, 'Temp'))
  pushTarget(
    targetList,
    seen,
    'temp',
    path.join(process.env.SystemRoot || process.env.windir || 'C:\\Windows', 'Temp'),
  )

  // Crash reports and Windows Error Reporting queues.
  pushTarget(targetList, seen, 'reports', path.join(local, 'CrashDumps'))
  pushTarget(targetList, seen, 'reports', path.join(local, 'Microsoft', 'Windows', 'WER', 'ReportArchive'))
  pushTarget(targetList, seen, 'reports', path.join(local, 'Microsoft', 'Windows', 'WER', 'ReportQueue'))
  pushTarget(targetList, seen, 'reports', path.join(local, 'Microsoft', 'Windows', 'WER', 'Temp'))

  // Windows internet cache.
  pushTarget(targetList, seen, 'internet', path.join(local, 'Microsoft', 'Windows', 'INetCache'))

  // Graphics shader caches, safe to rebuild automatically.
  pushTarget(targetList, seen, 'app', path.join(local, 'D3DSCache'))
  pushTarget(targetList, seen, 'app', path.join(local, 'NVIDIA', 'DXCache'))
  pushTarget(targetList, seen, 'app', path.join(local, 'NVIDIA', 'GLCache'))
  pushTarget(targetList, seen, 'app', path.join(local, 'AMD', 'DxCache'))
  pushTarget(targetList, seen, 'app', path.join(local, 'AMD', 'DxcCache'))
  pushTarget(targetList, seen, 'app', path.join(local, 'Intel', 'ShaderCache'))

  // Browser caches only. Passwords, cookies, history, and bookmarks are never touched.
  await addChromiumProfileCaches(
    targetList,
    seen,
    path.join(local, 'Google', 'Chrome', 'User Data'),
  )
  await addChromiumProfileCaches(
    targetList,
    seen,
    path.join(local, 'Microsoft', 'Edge', 'User Data'),
  )
  await addChromiumProfileCaches(
    targetList,
    seen,
    path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data'),
  )
  await addChromiumProfileCaches(
    targetList,
    seen,
    path.join(local, 'Vivaldi', 'User Data'),
  )
  await addFirefoxCaches(
    targetList,
    seen,
    path.join(local, 'Mozilla', 'Firefox', 'Profiles'),
  )

  return targetList
}

function shouldSkipFile(name) {
  const lower = name.toLowerCase()
  if (lower.startsWith('.')) return true
  if (lower.startsWith('~$')) return true
  return SKIP_FILE_NAMES.has(lower)
}

async function scanTargets(targets, options = {}) {
  const maxFiles = options.maxFiles ?? MAX_FILES
  const minAgeMs = options.minAgeMs ?? MIN_AGE_MS
  const now = options.now ?? Date.now()
  const candidates = []
  const groupStats = new Map()
  let truncated = false

  for (const target of targets) {
    const stack = [{ dir: target.path, depth: 0 }]

    while (stack.length > 0) {
      if (candidates.length >= maxFiles) {
        truncated = true
        break
      }

      const current = stack.pop()
      let entries
      try {
        entries = await fsp.readdir(current.dir, { withFileTypes: true })
      } catch {
        continue
      }

      for (const entry of entries) {
        if (candidates.length >= maxFiles) {
          truncated = true
          break
        }
        if (entry.isSymbolicLink()) continue

        const fullPath = path.join(current.dir, entry.name)

        if (entry.isDirectory()) {
          if (current.depth < MAX_DEPTH) {
            stack.push({ dir: fullPath, depth: current.depth + 1 })
          }
          continue
        }

        if (!entry.isFile() || shouldSkipFile(entry.name)) continue

        try {
          const stats = await fsp.lstat(fullPath)
          if (!stats.isFile() || stats.isSymbolicLink()) continue
          if (now - stats.mtimeMs < minAgeMs) continue

          candidates.push({
            path: fullPath,
            size: stats.size,
            modifiedAt: stats.mtimeMs,
            group: target.id,
          })

          const bucket = groupStats.get(target.id) || { files: 0, bytes: 0 }
          bucket.files += 1
          bucket.bytes += stats.size
          groupStats.set(target.id, bucket)
        } catch {
          // The file vanished or cannot be read. Skip it.
        }
      }
    }

    if (truncated) break
  }

  const groups = [...groupStats.entries()]
    .map(([id, stats]) => ({
      id,
      label: GROUP_LABELS[id] || 'Junk',
      files: stats.files,
      bytes: stats.bytes,
    }))
    .sort((a, b) => b.bytes - a.bytes)

  return {
    candidates,
    groups,
    files: candidates.length,
    bytes: groups.reduce((total, group) => total + group.bytes, 0),
    truncated,
    targetCount: targets.length,
  }
}

async function deleteCandidates(candidates, options = {}) {
  const minAgeMs = options.minAgeMs ?? MIN_AGE_MS
  const now = options.now ?? Date.now()
  const concurrency = options.concurrency ?? DELETE_CONCURRENCY

  let deleted = 0
  let bytes = 0
  let skipped = 0
  let cursor = 0

  const worker = async () => {
    while (cursor < candidates.length) {
      const candidate = candidates[cursor]
      cursor += 1

      try {
        const stats = await fsp.lstat(candidate.path)
        if (!stats.isFile() || stats.isSymbolicLink()) {
          skipped += 1
          continue
        }
        if (
          stats.size !== candidate.size ||
          Math.abs(stats.mtimeMs - candidate.modifiedAt) > 5
        ) {
          skipped += 1
          continue
        }
        if (now - stats.mtimeMs < minAgeMs) {
          skipped += 1
          continue
        }

        await fsp.rm(candidate.path, { force: true })
        deleted += 1
        bytes += candidate.size
      } catch {
        // In use, read-only, or already gone. Leave it alone.
        skipped += 1
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, candidates.length) }, () => worker()),
  )

  return { deleted, bytes, skipped }
}

module.exports = {
  discoverTargets,
  scanTargets,
  deleteCandidates,
  MIN_AGE_MS,
}
