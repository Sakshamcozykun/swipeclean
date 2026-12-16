const fsp = require('node:fs/promises')
const { shell } = require('electron')
const cleanup = require('../cleanup.cjs')

// A scan result is valid for ten minutes; after that the user is asked to
// check again rather than deleting from stale candidates.
const CLEANUP_TTL_MS = 10 * 60 * 1000

/**
 * Owns the junk-cleaner state (last scan, running flag) and the three IPC
 * handlers that drive it. It shares the "is a sprint busy?" check with the
 * scanner so the two features cannot run at the same time.
 */
function createJunkCleaner({ isBusy }) {
  let state = null
  let running = false

  async function scan() {
    const blocked = isBusy()
    if (blocked) return { ok: false, error: blocked }
    if (running) return { ok: false, error: 'A junk scan is already running.' }

    running = true
    try {
      const targets = await cleanup.discoverTargets()
      const result = await cleanup.scanTargets(targets)

      // Group the directories that were actually readable, so the UI can
      // reveal them and the user can see what was inspected.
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

      state = { candidates: result.candidates, scannedAt: Date.now() }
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
      running = false
    }
  }

  async function run(groups) {
    const blocked = isBusy()
    if (blocked) return { ok: false, error: blocked }
    if (running) return { ok: false, error: 'A junk clean is already running.' }

    running = true
    try {
      const lastScan = state
      state = null

      if (!lastScan) {
        return { ok: false, error: 'Run a fresh junk scan first.' }
      }
      if (Date.now() - lastScan.scannedAt > CLEANUP_TTL_MS) {
        return { ok: false, error: 'That junk scan is stale. Check again before cleaning.' }
      }

      let candidates = lastScan.candidates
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
      running = false
    }
  }

  async function reveal(targetPath) {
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
  }

  return { scan, run, reveal, isRunning: () => running }
}

module.exports = { createJunkCleaner, CLEANUP_TTL_MS }
