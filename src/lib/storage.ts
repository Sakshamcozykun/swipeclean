import type { Profile } from '../types'
import { dayKey, daysBetween } from './format'

const PROFILE_KEY = 'swipeclean.profile.v1'
const FOLDERS_KEY = 'swipeclean.folders.v1'

export const DAILY_GOAL = 10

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
