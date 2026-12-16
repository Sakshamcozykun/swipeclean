export type ThemeChoice = 'system' | 'dark' | 'light'
export type ResolvedTheme = 'dark' | 'light'

export interface UiPrefs {
  theme: ThemeChoice
  zoom: number
}

export const MIN_ZOOM = 0.8
export const MAX_ZOOM = 1.6
export const ZOOM_STEP = 0.05
export const DEFAULT_ZOOM = 1

const UI_KEY = 'swipeclean.ui.v1'

/** Keeps zoom on the slider's steps so buttons and drags agree. */
export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_ZOOM
  const stepped = Math.round(value / ZOOM_STEP) * ZOOM_STEP
  const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, stepped))
  return Math.round(clamped * 100) / 100
}

export function resolveTheme(choice: ThemeChoice, systemPrefersDark: boolean): ResolvedTheme {
  if (choice === 'system') return systemPrefersDark ? 'dark' : 'light'
  return choice
}

export function zoomLabel(zoom: number): string {
  return `${Math.round(clampZoom(zoom) * 100)}%`
}

export function loadUiPrefs(): UiPrefs {
  const defaults: UiPrefs = { theme: 'system', zoom: DEFAULT_ZOOM }
  try {
    const raw = localStorage.getItem(UI_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<UiPrefs>
    if (!parsed || typeof parsed !== 'object') return defaults
    return {
      theme:
        parsed.theme === 'dark' || parsed.theme === 'light' || parsed.theme === 'system'
          ? parsed.theme
          : defaults.theme,
      zoom: clampZoom(Number(parsed.zoom)),
    }
  } catch {
    return defaults
  }
}

export function saveUiPrefs(prefs: UiPrefs): void {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify(prefs))
  } catch {
    // Storage is full or blocked; the UI still works for this session.
  }
}
