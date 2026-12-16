import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const {
  categoryForExtension,
  formatBytes,
  buildReasons,
  clutterScore,
  folderScore,
  looksLikeBundle,
  normalizeFilters,
  normalizeSort,
  candidateComparator,
} = require('../electron/lib/classify.cjs')

const MB = 1024 * 1024
const GB = 1024 * MB

const file = (name) => ({ name, isFile: () => true, isDirectory: () => false, isSymbolicLink: () => false })
const dir = (name) => ({ name, isFile: () => false, isDirectory: () => true, isSymbolicLink: () => false })

describe('categoryForExtension', () => {
  it('maps known extensions to categories', () => {
    expect(categoryForExtension('jpg')).toBe('image')
    expect(categoryForExtension('mkv')).toBe('video')
    expect(categoryForExtension('flac')).toBe('audio')
    expect(categoryForExtension('exe')).toBe('installer')
    expect(categoryForExtension('zip')).toBe('archive')
    expect(categoryForExtension('tsx')).toBe('code')
  })

  it('falls back to other', () => {
    expect(categoryForExtension('xyz')).toBe('other')
    expect(categoryForExtension('')).toBe('other')
  })
})

describe('formatBytes', () => {
  it('formats with sensible precision', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1024)).toBe('1 KB')
    expect(formatBytes(1536)).toBe('1.50 KB')
    expect(formatBytes(100 * MB)).toBe('100 MB')
    expect(formatBytes(5 * GB)).toBe('5 GB')
  })

  it('handles nonsense inputs', () => {
    expect(formatBytes(-1)).toBe('0 B')
    expect(formatBytes(Number.NaN)).toBe('0 B')
  })
})

describe('buildReasons', () => {
  const base = {
    size: 10 * MB,
    ageDays: 10,
    extension: 'jpg',
    category: 'image',
    filePath: 'C:\\Users\\me\\Pictures\\a.jpg',
    duplicateCount: 1,
  }

  it('names the junk signals', () => {
    const reasons = buildReasons({
      ...base,
      extension: 'tmp',
      filePath: 'C:\\Users\\me\\Downloads\\installer.tmp',
      size: 2 * GB,
      ageDays: 800,
      duplicateCount: 3,
    })
    expect(reasons).toContain('Possible duplicate ×3')
    expect(reasons).toContain('Temp / cache')
    expect(reasons.length).toBeLessThanOrEqual(3)
  })

  it('falls back to the category label', () => {
    expect(buildReasons(base)).toEqual(['Photo'])
  })

  it('flags installers and downloads', () => {
    const reasons = buildReasons({
      ...base,
      extension: 'exe',
      category: 'installer',
      filePath: 'C:\\Users\\me\\Downloads\\setup.exe',
    })
    expect(reasons).toContain('Installer')
    expect(reasons).toContain('In Downloads')
  })
})

describe('scoring', () => {
  const base = {
    size: 5 * MB,
    ageDays: 30,
    extension: 'jpg',
    category: 'image',
    filePath: 'C:\\Users\\me\\Pictures\\a.jpg',
    duplicateCount: 1,
  }

  it('ranks temp files above normal photos', () => {
    const junk = clutterScore({ ...base, extension: 'tmp', filePath: 'C:\\x\\a.tmp' })
    expect(junk).toBeGreaterThan(clutterScore(base))
  })

  it('ranks installers above archives', () => {
    const installer = clutterScore({ ...base, category: 'installer', extension: 'exe' })
    const archive = clutterScore({ ...base, category: 'archive', extension: 'zip' })
    expect(installer).toBeGreaterThan(archive)
  })

  it('adds a little for partial folder packs', () => {
    const summary = { size: 100 * MB, ageDays: 200 }
    expect(folderScore({ ...summary, partial: true })).toBeGreaterThan(folderScore(summary))
  })
})

describe('looksLikeBundle', () => {
  it('never treats the scan root as a bundle', () => {
    expect(looksLikeBundle('C:\\Games', [file('game.exe')], 0)).toBe(false)
  })

  it('recognises game folders by name', () => {
    expect(looksLikeBundle('C:\\Games\\Steam', [file('readme.txt')], 2)).toBe(true)
  })

  it('recognises markers such as steam_api64.dll', () => {
    expect(looksLikeBundle('C:\\Games\\Some Game', [file('steam_api64.dll')], 2)).toBe(true)
  })

  it('recognises an executable with a content directory', () => {
    expect(
      looksLikeBundle('C:\\Games\\Some Game', [file('game.exe'), dir('game_data')], 2),
    ).toBe(true)
  })

  it('leaves ordinary photo folders alone', () => {
    expect(
      looksLikeBundle('C:\\Users\\me\\Pictures', [file('a.jpg'), file('b.jpg'), dir('2024')], 2),
    ).toBe(false)
  })
})

describe('normalisation and ordering', () => {
  it('drops unknown filters and clamps negatives', () => {
    expect(
      normalizeFilters({ categories: ['image', 'nope', 'image'], minBytes: -5, olderThanDays: '3' }),
    ).toEqual({ categories: ['image'], minBytes: 0, olderThanDays: 3 })
    expect(normalizeFilters(undefined)).toEqual({ categories: [], minBytes: 0, olderThanDays: 0 })
  })

  it('falls back to the best sort', () => {
    expect(normalizeSort('name')).toBe('name')
    expect(normalizeSort('nonsense')).toBe('best')
    expect(normalizeSort(undefined)).toBe('best')
  })

  it('sorts by score, size and natural name order', () => {
    const items = [
      { name: 'file10.jpg', size: 10, score: 1, modifiedAt: 1 },
      { name: 'file2.jpg', size: 50, score: 5, modifiedAt: 2 },
    ]
    expect([...items].sort(candidateComparator('best'))[0].name).toBe('file2.jpg')
    expect([...items].sort(candidateComparator('largest'))[0].name).toBe('file2.jpg')
    expect([...items].sort(candidateComparator('name'))[0].name).toBe('file2.jpg')
  })
})
