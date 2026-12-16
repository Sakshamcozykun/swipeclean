import { describe, expect, it } from 'vitest'
import type { ScanSettings } from '../types'
import { buildScanRequest, MAX_FOLDERS, mergeFolders } from './scan-request'

const settings: ScanSettings = {
  scope: 'folders',
  drive: 'C:\\',
  destination: 'recycle',
  archivePath: 'C:\\Users\\me\\archive.zip',
  categories: ['image'],
  minBytes: 1024,
  olderThanDays: 30,
  sortBy: 'best',
}

describe('buildScanRequest', () => {
  it('passes folders through for a folder sweep', () => {
    const request = buildScanRequest(settings, ['C:\\Downloads'])
    expect(request.folders).toEqual(['C:\\Downloads'])
    expect(request.scope).toBe('folders')
    expect(request.drive).toBeNull()
    expect(request.filters).toEqual({
      categories: ['image'],
      minBytes: 1024,
      olderThanDays: 30,
    })
  })

  it('keeps the drive only for a drive sweep', () => {
    expect(buildScanRequest({ ...settings, scope: 'drive' }, []).drive).toBe('C:\\')
  })

  it('drops the archive path unless the sprint is zipped', () => {
    expect(buildScanRequest(settings, []).archivePath).toBeNull()
    expect(
      buildScanRequest({ ...settings, destination: 'zip' }, []).archivePath,
    ).toBe('C:\\Users\\me\\archive.zip')
  })
})

describe('mergeFolders', () => {
  it('skips duplicates ignoring case', () => {
    const result = mergeFolders(['C:\\Music'], ['c:\\music', 'D:\\Photos'])
    expect(result.folders).toEqual(['C:\\Music', 'D:\\Photos'])
    expect(result.added).toBe(1)
  })

  it('stops at the folder limit', () => {
    const existing = Array.from({ length: MAX_FOLDERS }, (_, i) => `C:\\f${i}`)
    const result = mergeFolders(existing, ['D:\\extra'])
    expect(result.folders).toHaveLength(MAX_FOLDERS)
    expect(result.added).toBe(0)
  })

  it('reports nothing added for an empty pick', () => {
    expect(mergeFolders(['C:\\Music'], [])).toEqual({
      folders: ['C:\\Music'],
      added: 0,
    })
  })
})
