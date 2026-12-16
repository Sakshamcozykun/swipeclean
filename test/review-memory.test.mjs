import { createRequire } from 'node:module'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { createReviewMemory } = require('../electron/lib/review-memory.cjs')

const roots = []

async function makeRoot() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'swipeclean-review-'))
  roots.push(root)
  return root
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })))
})

describe('review memory', () => {
  it('remembers a judged file and matches it by size and mtime', async () => {
    const root = await makeRoot()
    const filePath = path.join(root, 'poster.jpg')
    await fs.writeFile(filePath, 'hello')

    const memory = createReviewMemory({
      getUserDataPath: () => path.join(root, 'user-data'),
      resolveRoot: () => root,
    })

    const recorded = await memory.record({
      path: filePath,
      size: 5,
      modifiedAt: 1_000,
      decision: 'keep',
      kind: 'file',
    })
    expect(recorded).toBe(true)

    const store = await memory.load(root)
    expect(memory.isFileReviewed(store.entries, filePath, { size: 5, mtimeMs: 1_000 })).toBe(true)
    // A different size or mtime means the user should see the card again.
    expect(memory.isFileReviewed(store.entries, filePath, { size: 6, mtimeMs: 1_000 })).toBe(false)
    expect(memory.isFileReviewed(store.entries, filePath, { size: 5, mtimeMs: 9_000 })).toBe(false)
  })

  it('persists memory to disk and reloads it', async () => {
    const root = await makeRoot()
    const filePath = path.join(root, 'video.mkv')

    const first = createReviewMemory({
      getUserDataPath: () => path.join(root, 'user-data'),
      resolveRoot: () => root,
    })
    await first.record({
      path: filePath,
      size: 42,
      modifiedAt: 500,
      decision: 'trash',
      kind: 'file',
    })

    const storePath = path.join(root, '.swipeclean', 'reviewed.json')
    const saved = JSON.parse(await fs.readFile(storePath, 'utf8'))
    expect(saved.version).toBe(1)
    expect(saved.files[filePath.toLowerCase()].decision).toBe('trash')

    const second = createReviewMemory({
      getUserDataPath: () => path.join(root, 'user-data'),
      resolveRoot: () => root,
    })
    const reloaded = await second.load(root)
    expect(reloaded.entries.size).toBe(1)
  })

  it('matches folder packs by file count, size and mtime', async () => {
    const root = await makeRoot()
    const folderPath = path.join(root, 'Some Game')
    await fs.mkdir(folderPath)

    const memory = createReviewMemory({
      getUserDataPath: () => path.join(root, 'user-data'),
      resolveRoot: () => root,
    })
    await memory.record({
      path: folderPath,
      size: 10_000,
      modifiedAt: 2_000,
      decision: 'keep',
      kind: 'folder',
      fileCount: 12,
    })

    const store = await memory.load(root)
    const summary = { size: 10_200, fileCount: 12, modifiedAt: 2_100 }
    expect(memory.isFolderReviewed(store.entries, folderPath, summary)).toBe(true)
    expect(
      memory.isFolderReviewed(store.entries, folderPath, { ...summary, fileCount: 13 }),
    ).toBe(false)
  })

  it('ignores entries outside the scanned roots', async () => {
    const root = await makeRoot()
    const memory = createReviewMemory({
      getUserDataPath: () => path.join(root, 'user-data'),
      resolveRoot: () => null,
    })
    const recorded = await memory.record({
      path: path.join(root, 'x.bin'),
      size: 1,
      modifiedAt: 1,
      decision: 'keep',
    })
    expect(recorded).toBe(false)
  })

  it('rejects entries without usable size or mtime', async () => {
    const root = await makeRoot()
    const memory = createReviewMemory({
      getUserDataPath: () => path.join(root, 'user-data'),
      resolveRoot: () => root,
    })
    expect(
      await memory.record({ path: path.join(root, 'x'), size: 'big', modifiedAt: 1 }),
    ).toBe(false)
    expect(await memory.record(null)).toBe(false)
  })
})
