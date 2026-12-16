import { createRequire } from 'node:module'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { summarizeFolder } = require('../electron/lib/folders.cjs')

const roots = []

async function makeTree(spec) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'swipeclean-folders-'))
  roots.push(root)
  for (const [relative, content] of Object.entries(spec)) {
    const target = path.join(root, relative)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, content)
  }
  return root
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })))
})

describe('summarizeFolder', () => {
  it('sums nested files and counts them', async () => {
    const root = await makeTree({
      'a.bin': Buffer.alloc(100),
      'nested/b.bin': Buffer.alloc(50),
      'nested/deeper/c.bin': Buffer.alloc(25),
    })

    const summary = await summarizeFolder(root)
    expect(summary.size).toBe(175)
    expect(summary.fileCount).toBe(3)
    expect(summary.partial).toBe(false)
    expect(summary.dirCount).toBeGreaterThanOrEqual(2)
  })

  it('returns an empty summary for an empty folder', async () => {
    const root = await makeTree({})
    const summary = await summarizeFolder(root)
    expect(summary.size).toBe(0)
    expect(summary.fileCount).toBe(0)
  })

  it('uses the folder mtime when it can be read', async () => {
    const root = await makeTree({ 'a.bin': 'x' })
    const summary = await summarizeFolder(root)
    expect(Number.isFinite(summary.modifiedAt)).toBe(true)
    expect(summary.modifiedAt).toBeGreaterThan(0)
  })

  it('does not throw for a missing folder', async () => {
    const summary = await summarizeFolder(path.join(os.tmpdir(), 'swipeclean-does-not-exist'))
    expect(summary.size).toBe(0)
    expect(summary.fileCount).toBe(0)
  })
})
