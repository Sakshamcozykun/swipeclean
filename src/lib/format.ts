import type { FileCategory } from '../types'

const compactNumber = new Intl.NumberFormat('en-US')

export function formatNumber(value: number): string {
  return compactNumber.format(Math.max(0, Math.round(value)))
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** exponent
  const decimals = exponent === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(decimals).replace(/\.0+$/, '')} ${units[exponent]}`
}

export function ageLabel(days: number): string {
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 30) return `${days} days ago`
  if (days < 365) {
    const months = Math.max(1, Math.round(days / 30))
    return `${months} mo ago`
  }
  const years = Math.max(1, Math.round(days / 365))
  return `${years} yr${years === 1 ? '' : 's'} ago`
}

export function lastSeenLabel(timestamp: number): string {
  const days = Math.max(0, Math.floor((Date.now() - timestamp) / 86_400_000))
  return ageLabel(days)
}

export function dayKey(date = new Date()): string {
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function daysBetween(from: string, to: string): number | null {
  const fromMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(from)
  const toMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(to)
  if (!fromMatch || !toMatch) return null

  const fromDate = new Date(
    Number(fromMatch[1]),
    Number(fromMatch[2]) - 1,
    Number(fromMatch[3]),
  )
  const toDate = new Date(Number(toMatch[1]), Number(toMatch[2]) - 1, Number(toMatch[3]))
  return Math.round((toDate.getTime() - fromDate.getTime()) / 86_400_000)
}

export interface LevelInfo {
  level: number
  progress: number
  currentFloor: number
  nextLevelXp: number
  xpIntoLevel: number
}

export function levelInfo(xp: number): LevelInfo {
  const step = 420
  const safeXp = Math.max(0, xp)
  const level = Math.floor(Math.sqrt(safeXp / step)) + 1
  const currentFloor = step * (level - 1) ** 2
  const nextLevelXp = step * level ** 2
  const span = Math.max(1, nextLevelXp - currentFloor)
  const progress = Math.min(1, Math.max(0, (safeXp - currentFloor) / span))

  return {
    level,
    progress,
    currentFloor,
    nextLevelXp: nextLevelXp - safeXp,
    xpIntoLevel: safeXp - currentFloor,
  }
}

export function xpForTrash(size: number, comboAfter: number): number {
  const sizeMb = Math.max(0, size) / (1024 * 1024)
  const sizeBonus = Math.min(40, Math.round(Math.sqrt(sizeMb) * 2))
  const streakBonus = Math.min(20, comboAfter * 2)
  return 10 + sizeBonus + streakBonus
}

export function comboMultiplier(combo: number): string {
  const multiplier = 1 + Math.min(combo, 20) * 0.05
  return `×${multiplier.toFixed(2).replace(/0$/, '')}`
}

export function categoryLabel(category: FileCategory): string {
  const labels: Record<FileCategory, string> = {
    image: 'Photo',
    video: 'Video',
    audio: 'Audio',
    document: 'Document',
    archive: 'Archive',
    installer: 'Installer',
    code: 'Project file',
    folder: 'Folder pack',
    other: 'File',
  }
  return labels[category]
}

export function basename(filePath: string): string {
  const trimmed = filePath.replace(/[\\/]+$/, '')
  const pieces = trimmed.split(/[\\/]/)
  return pieces[pieces.length - 1] || filePath
}

export function shortPath(filePath: string, maxLength = 48): string {
  if (filePath.length <= maxLength) return filePath
  const start = filePath.slice(0, Math.max(8, maxLength - 24))
  const end = filePath.slice(-18)
  return `${start}…${end}`
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`
  return `${(ms / 1000).toFixed(1)} s`
}
