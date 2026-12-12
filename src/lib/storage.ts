import type { Profile, ScanSettings } from '../types'
import { dayKey, daysBetween } from './format'

const PROFILE_KEY = 'swipeclean.profile.v1'
const FOLDERS_KEY = 'swipeclean.folders.v1'
const SETTINGS_KEY = 'swipeclean.settings.v1'

export const DAILY_GOAL = 10

export const MIN_SIZE_OPTIONS = [
  { label: 'Any size', value: 0 },
  { label: '10 MB+', value: 10 * 1024 ** 2 },
  { label: '100 MB+', value: 100 * 1024 ** 2 },
  { label: '500 MB+', value: 500 * 1024 ** 2 },
  { label: '1 GB+', value: 1024 ** 3 },
  { label: '5 GB+', value: 5 * 1024 ** 3 },
] as const

export const AGE_OPTIONS = [
  { label: 'Any age', value: 0 },
  { label: '30+ days old', value: 30 },
  { label: '6+ months old', value: 182 },
  { label: '1+ year old', value: 365 },
  { label: '2+ years old', value: 730 },
] as const

export const SORT_OPTIONS = [
  { id: 'best', label: 'Best match' },
  { id: 'largest', label: 'Largest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'newest', label: 'Newest first' },
  { id: 'name', label: 'Name A–Z' },
] as const

export function createDefaultSettings(): ScanSettings {
  return {
    scope: 'folders',
    drive: null,
    destination: 'recycle',
    archivePath: null,
    categories: [],
    minBytes: 0,
    olderThanDays: 0,
    sortBy: 'best',
  }
}

export function loadSettings(): ScanSettings {
  const defaults = createDefaultSettings()
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<ScanSettings>
    if (!parsed || typeof parsed !== 'object') return defaults

    const scope =
      parsed.scope === 'device' || parsed.scope === 'drive' ? parsed.scope : 'folders'
    const destination = parsed.destination === 'zip' ? 'zip' : 'recycle'
    const sortBy =
      parsed.sortBy === 'largest' ||
      parsed.sortBy === 'oldest' ||
      parsed.sortBy === 'newest' ||
      parsed.sortBy === 'name'
        ? parsed.sortBy
        : 'best'
    const categories = Array.isArray(parsed.categories)
      ? [...new Set(parsed.categories.filter((item): item is ScanSettings['categories'][number] => typeof item === 'string'))]
      : []

    return {
      scope,
      drive: typeof parsed.drive === 'string' ? parsed.drive : null,
      destination,
      archivePath: typeof parsed.archivePath === 'string' ? parsed.archivePath : null,
      categories,
      minBytes:
        typeof parsed.minBytes === 'number' && Number.isFinite(parsed.minBytes)
          ? Math.max(0, parsed.minBytes)
          : 0,
      olderThanDays:
        typeof parsed.olderThanDays === 'number' && Number.isFinite(parsed.olderThanDays)
          ? Math.max(0, parsed.olderThanDays)
          : 0,
      sortBy,
    }
  } catch {
    return defaults
  }
}

export function saveSettings(settings: ScanSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // Ignore persistence errors.
  }
}

export function createDefaultProfile(): Profile {
  return {
    xp: 0,
    totalTrashed: 0,
    totalBytes: 0,
    bestCombo: 0,
    dayStreak: 0,
    lastCleanDate: null,
    todayDate: null,
    todayTrashed: 0,
    todayBytes: 0,
    soundOn: true,
  }
}

function asFiniteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : fallback
}

export function loadProfile(): Profile {
  const defaults = createDefaultProfile()
  try {
    const raw = localStorage.getItem(PROFILE_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<Profile>
    if (!parsed || typeof parsed !== 'object') return defaults

    const today = dayKey()
    const lastCleanDate =
      typeof parsed.lastCleanDate === 'string' ? parsed.lastCleanDate : null
    let dayStreak = Math.round(asFiniteNumber(parsed.dayStreak))

    if (lastCleanDate) {
      const gap = daysBetween(lastCleanDate, today)
      if (gap !== null && gap > 1) dayStreak = 0
    } else {
      dayStreak = 0
    }

    return {
      xp: Math.round(asFiniteNumber(parsed.xp)),
      totalTrashed: Math.round(asFiniteNumber(parsed.totalTrashed)),
      totalBytes: Math.round(asFiniteNumber(parsed.totalBytes)),
      bestCombo: Math.round(asFiniteNumber(parsed.bestCombo)),
      dayStreak,
      lastCleanDate,
      todayDate: typeof parsed.todayDate === 'string' ? parsed.todayDate : null,
      todayTrashed:
        parsed.todayDate === today ? Math.round(asFiniteNumber(parsed.todayTrashed)) : 0,
      todayBytes:
        parsed.todayDate === today ? Math.round(asFiniteNumber(parsed.todayBytes)) : 0,
      soundOn: parsed.soundOn !== false,
    }
  } catch {
    return defaults
  }
}

export function saveProfile(profile: Profile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile))
  } catch {
    // Persistence is a nice-to-have. The app still works without it.
  }
}

export function applyTrashToProfile(profile: Profile, size: number, xpGain: number): Profile {
  const today = dayKey()
  const sameDay = profile.todayDate === today
  let dayStreak = profile.dayStreak
  let lastCleanDate = profile.lastCleanDate

  if (lastCleanDate !== today) {
    const gap = lastCleanDate ? daysBetween(lastCleanDate, today) : null
    dayStreak = gap === 1 ? Math.max(1, profile.dayStreak + 1) : 1
    lastCleanDate = today
  }

  return {
    ...profile,
    xp: profile.xp + xpGain,
    totalTrashed: profile.totalTrashed + 1,
    totalBytes: profile.totalBytes + size,
    dayStreak,
    lastCleanDate,
    todayDate: today,
    todayTrashed: (sameDay ? profile.todayTrashed : 0) + 1,
    todayBytes: (sameDay ? profile.todayBytes : 0) + size,
  }
}

export function rollDailyProfile(profile: Profile): Profile {
  const today = dayKey()
  if (profile.todayDate === today) return profile

  let dayStreak = profile.dayStreak
  if (profile.lastCleanDate) {
    const gap = daysBetween(profile.lastCleanDate, today)
    if (gap !== null && gap > 1) dayStreak = 0
  } else {
    dayStreak = 0
  }

  return {
    ...profile,
    dayStreak,
    todayDate: today,
    todayTrashed: 0,
    todayBytes: 0,
  }
}

export function loadFolders(): string[] {
  try {
    const raw = localStorage.getItem(FOLDERS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return [...new Set(parsed.filter((item): item is string => typeof item === 'string'))]
  } catch {
    return []
  }
}

export function saveFolders(folders: string[]): void {
  try {
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders))
  } catch {
    // Ignore persistence errors.
  }
}
