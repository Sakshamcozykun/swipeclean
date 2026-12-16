import { createRequire } from 'node:module'
import path from 'node:path'
import os from 'node:os'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const {
  isPathInside,
  isDriveRoot,
  isProtectedRoot,
  shouldSkipDirectory,
  shouldSkipFile,
} = require('../electron/lib/paths.cjs')

describe('isPathInside', () => {
  const root = path.join(os.tmpdir(), 'sweep-root')

  it('accepts a strict descendant', () => {
    expect(isPathInside(root, path.join(root, 'a', 'b.txt'))).toBe(true)
  })

  it('rejects the root itself', () => {
    expect(isPathInside(root, root)).toBe(false)
  })

  it('rejects siblings and traversal', () => {
    expect(isPathInside(root, path.join(os.tmpdir(), 'other', 'x'))).toBe(false)
    expect(isPathInside(root, path.join(root, '..', 'x'))).toBe(false)
  })
})

describe.skipIf(process.platform !== 'win32')('Windows paths', () => {
  it('detects drive roots', () => {
    expect(isDriveRoot('C:\\')).toBe(true)
    expect(isDriveRoot('D:\\')).toBe(true)
    expect(isDriveRoot('C:\\Users')).toBe(false)
  })

  it('protects system locations', () => {
    expect(isProtectedRoot('C:\\')).toBe(true)
    expect(isProtectedRoot('C:\\Windows')).toBe(true)
    expect(isProtectedRoot('C:\\Windows\\System32')).toBe(true)
    expect(isProtectedRoot('C:\\Program Files\\Some App')).toBe(true)
    expect(isProtectedRoot('C:\\Users')).toBe(true)
    expect(isProtectedRoot(path.join(os.homedir(), 'AppData'))).toBe(true)
    expect(isProtectedRoot(path.join(os.homedir(), 'AppData', 'Local'))).toBe(true)
  })

  it('allows user folders below the protected roots', () => {
    expect(isProtectedRoot(path.join(os.homedir(), 'Documents'))).toBe(false)
    expect(isProtectedRoot(path.join(os.homedir(), 'AppData', 'Local', 'Temp'))).toBe(false)
  })
})

describe('skip rules', () => {
  it('never skips the top-level folder it was asked to scan', () => {
    expect(shouldSkipDirectory('node_modules', 0)).toBe(false)
    expect(shouldSkipDirectory('.git', 0)).toBe(false)
  })

  it('skips known noise directories below the root', () => {
    expect(shouldSkipDirectory('node_modules', 1)).toBe(true)
    expect(shouldSkipDirectory('.git', 1)).toBe(true)
    expect(shouldSkipDirectory('$Recycle.Bin', 1)).toBe(true)
    expect(shouldSkipDirectory('partial.tmp', 1)).toBe(true)
    expect(shouldSkipDirectory('Photos', 1)).toBe(false)
  })

  it('skips system and hidden files', () => {
    expect(shouldSkipFile('.hidden')).toBe(true)
    expect(shouldSkipFile('~$report.docx')).toBe(true)
    expect(shouldSkipFile('NTUSER.DAT')).toBe(true)
    expect(shouldSkipFile('ntuser.dat.LOG1')).toBe(true)
    expect(shouldSkipFile('Thumbs.db')).toBe(true)
    expect(shouldSkipFile('holiday.jpg')).toBe(false)
  })
})
