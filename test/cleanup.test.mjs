import { createRequire } from 'node:module'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { scanTargets, deleteCandidates } = require('../electron/cleanup.cjs')

const roots = []

async function makeCache(spec) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'swipeclean-cleanup-'))
  roots.push(root)
  for (const [name, content] of Object.entries(spec)) {
    await fs.writeFile(path.join(root, name), content)
  }
  return root
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })))
})

const scan = (targets, options = {}) =>
  scanTargets(targets, { maxFiles: 100, minAgeMs: 0, now: Date.now() + 1000, ...options })

describe('scanTargets', () => {
  it('collects old files and skips system noise', async () => {
    const root = await makeCache({
      'a.log': 'x'.repeat(100),
      'b.tmp': 'y'.repeat(50),
      'desktop.ini': 'no',
      'normal.txt': 'z',
    })

    const result = await scan([{ id: 'temp', path: root }])
    const names = result.candidates.map((candidate) => path.basename(candidate.path)).sort()
    expect(names).toEqual(['a.log', 'b.tmp', 'normal.txt'])
    expect(result.files).toBe(3)
    expect(result.bytes).toBe(151)
    expect(result.truncated).toBe(false)
    expect(result.groups).toEqual([
      { id: 'temp', label: 'Temp files', files: 3, bytes: 151 },
    ])
  })

  it('skips files newer than the minimum age', async () => {
    const root = await makeCache({ 'fresh.log': 'x' })
    const result = await scan([{ id: 'temp', path: root }], { minAgeMs: 60 * 60 * 1000 })
    expect(result.files).toBe(0)
  })

  it('stops at maxFiles and reports truncation', async () => {
    const root = await makeCache({ 'a.log': 'a', 'b.log': 'b', 'c.log': 'c' })
    const result = await scan([{ id: 'temp', path: root }], { maxFiles: 2 })
    expect(result.files).toBe(2)
    expect(result.truncated).toBe(true)
  })

  it('ignores directories that cannot be read', async () => {
    const missing = path.join(os.tmpdir(), 'swipeclean-missing-cache')
    const result = await scan([{ id: 'temp', path: missing }])
    expect(result.files).toBe(0)
    expect(result.candidates).toEqual([])
  })
})

describe('deleteCandidates', () => {
  it('removes files that are still unchanged', async () => {
    const root = await makeCache({ 'a.log': 'aaaa', 'b.log': 'bbbb' })
    const { candidates } = await scan([{ id: 'temp', path: root }])

    const result = await deleteCandidates(candidates, { minAgeMs: 0, concurrency: 2 })
    expect(result.deleted).toBe(2)
    expect(result.skipped).toBe(0)
    expect(result.bytes).toBe(8)
    await expect(fs.access(path.join(root, 'a.log'))).rejects.toThrow()
    await expect(fs.access(path.join(root, 'b.log'))).rejects.toThrow()
  })

  it('refuses to delete a file that changed after the scan', async () => {
    const root = await makeCache({ 'a.log': 'aaaa' })
    const { candidates } = await scan([{ id: 'temp', path: root }])

    await fs.writeFile(path.join(root, 'a.log'), 'much longer content now')

    const result = await deleteCandidates(candidates, { minAgeMs: 0 })
    expect(result.deleted).toBe(0)
    expect(result.skipped).toBe(1)
    await expect(fs.access(path.join(root, 'a.log'))).resolves.toBeUndefined()
  })

  it('refuses to delete a file that became too fresh', async () => {
    const root = await makeCache({ 'a.log': 'aaaa' })
    const { candidates } = await scan([{ id: 'temp', path: root }])

    const future = Date.now() + 60 * 60 * 1000
    const result = await deleteCandidates(candidates, { minAgeMs: 2 * 60 * 60 * 1000, now: future })
    expect(result.deleted).toBe(0)
    expect(result.skipped).toBe(1)
  })

  it('skips candidates that vanished between scan and delete', async () => {
    const root = await makeCache({ 'a.log': 'aaaa' })
    const { candidates } = await scan([{ id: 'temp', path: root }])
    await fs.rm(path.join(root, 'a.log'))

    const result = await deleteCandidates(candidates, { minAgeMs: 0 })
    expect(result.deleted).toBe(0)
    expect(result.skipped).toBe(1)
  })

  it('handles an empty candidate list', async () => {
    const result = await deleteCandidates([], { minAgeMs: 0 })
    expect(result).toEqual({ deleted: 0, bytes: 0, skipped: 0 })
  })
})
