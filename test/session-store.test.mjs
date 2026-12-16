import { createRequire } from 'node:module'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { createSessionStore } = require('../electron/lib/session-store.cjs')

const roots = []

async function makeStore() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'swipeclean-session-'))
  roots.push(root)
  return { root, store: createSessionStore({ getUserDataPath: () => root }) }
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })))
})

describe('session store', () => {
  it('filters queue entries that cannot be trusted', () => {
    const store = createSessionStore({ getUserDataPath: () => os.tmpdir() })
    const queue = store.normalizeSavedQueue([
      { path: 'C:\\a.txt', name: 'a.txt', size: '12', modifiedAt: '99' },
      { path: 42, name: 'b.txt', size: 1, modifiedAt: 1 },
      { path: 'C:\\c.txt', name: 'c.txt', size: 'x', modifiedAt: 1 },
      null,
    ])
    expect(queue).toHaveLength(1)
    expect(queue[0].name).toBe('a.txt')

    expect(store.normalizeSavedQueue('nope')).toEqual([])
  })

  it('normalises decisions and trims them to the queue length', () => {
    const store = createSessionStore({ getUserDataPath: () => os.tmpdir() })
    expect(store.normalizeSavedDecisions(['trash', 'keep', 'bogus', 'keep'], 2)).toEqual([
      'trash',
      'keep',
    ])
    expect(store.normalizeSavedDecisions('nope', 3)).toEqual([])
  })

  it('coerces isFolder on hydrated queue entries', () => {
    const store = createSessionStore({ getUserDataPath: () => os.tmpdir() })
    const queue = store.queueFromSaved([
      { path: 'C:\\f', name: 'f', size: 1, modifiedAt: 2 },
      { path: 'C:\\d', name: 'd', size: 1, modifiedAt: 2, isFolder: 1 },
    ])
    expect(queue[0].isFolder).toBe(false)
    expect(queue[1].isFolder).toBe(true)
  })

  it('writes, reads and removes the session file', async () => {
    const { root, store } = await makeStore()
    const payload = {
      version: 1,
      status: 'active',
      queue: [{ path: 'C:\\a.txt', name: 'a.txt', size: 1, modifiedAt: 2 }],
      decisions: ['keep'],
    }

    await store.write(payload)
    expect(await store.read()).toEqual(payload)
    expect(store.sessionFilePath()).toBe(path.join(root, 'active-session.json'))

    await store.remove()
    await expect(store.read()).rejects.toThrow()
  })

  it('serialises concurrent writes so the last one wins', async () => {
    const { store } = await makeStore()
    const first = store.write({ version: 1, marker: 'first' })
    const second = store.write({ version: 1, marker: 'second' })

    await Promise.all([first, second])
    await store.wait()
    expect((await store.read()).marker).toBe('second')
  })

  it('keeps the previous file when a write fails', async () => {
    const { root, store } = await makeStore()
    await store.write({ version: 1, marker: 'good' })

    // Make the temp path unwritable by replacing the directory with a file.
    const blocker = path.join(root, 'blocked')
    await fs.writeFile(blocker, 'x')
    const broken = createSessionStore({ getUserDataPath: () => blocker })
    await broken.write({ version: 1, marker: 'nope' })

    expect((await store.read()).marker).toBe('good')
  })
})
