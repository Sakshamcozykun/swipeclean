import { useCallback, useEffect, useState } from 'react'
import {
  DEFAULT_ZOOM,
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_STEP,
  clampZoom,
  loadUiPrefs,
  resolveTheme,
  saveUiPrefs,
  type ResolvedTheme,
  type ThemeChoice,
} from '../lib/ui-prefs'

const THEME_COLORS: Record<ResolvedTheme, { background: string; symbol: string }> = {
  dark: { background: '#0a0b0f', symbol: '#f4f1e8' },
  light: { background: '#f7f4ec', symbol: '#14171d' },
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true
}

/**
 * Theme and zoom. Both are persisted, applied to the whole page, and driven by
 * three equivalent controls: the title bar, the keyboard and pinch/ctrl-wheel.
 */
export function useUiPrefs() {
  const [prefs, setPrefs] = useState(loadUiPrefs)
  const [systemDark, setSystemDark] = useState(systemPrefersDark)

  const theme = resolveTheme(prefs.theme, systemDark)
  const zoom = clampZoom(prefs.zoom)

  useEffect(() => {
    saveUiPrefs(prefs)
  }, [prefs])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.swipeclean?.setTheme?.(THEME_COLORS[theme])
  }, [theme])

  useEffect(() => {
    // The caption buttons are drawn by the OS at a fixed size, so the space
    // reserved for them has to be expressed in device pixels: divide by the
    // zoom factor because CSS pixels grow when zoomed in.
    document.documentElement.style.setProperty(
      '--titlebar-reserve',
      `${Math.round(152 / zoom)}px`,
    )
    window.swipeclean?.setZoom?.(zoom)
  }, [zoom])

  const setZoom = useCallback((next: number) => {
    setPrefs((current) => ({ ...current, zoom: clampZoom(next) }))
  }, [])

  const nudgeZoom = useCallback((delta: number) => {
    setPrefs((current) => ({ ...current, zoom: clampZoom(current.zoom + delta) }))
  }, [])

  const resetZoom = useCallback(() => {
    setPrefs((current) => ({ ...current, zoom: DEFAULT_ZOOM }))
  }, [])

  const setTheme = useCallback((next: ThemeChoice) => {
    setPrefs((current) => ({ ...current, theme: next }))
  }, [])

  // Toggling always lands on an explicit theme: "system" is only the starting
  // point, so the button never leaves the user guessing what it did.
  const toggleTheme = useCallback(() => {
    setPrefs((current) => {
      const currentTheme = resolveTheme(current.theme, systemPrefersDark())
      return { ...current, theme: currentTheme === 'dark' ? 'light' : 'dark' }
    })
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      if (event.key === '=' || event.key === '+') {
        event.preventDefault()
        nudgeZoom(ZOOM_STEP)
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault()
        nudgeZoom(-ZOOM_STEP)
      } else if (event.key === '0') {
        event.preventDefault()
        resetZoom()
      }
    }

    // A trackpad pinch arrives as ctrl+wheel, so this covers pinch and
    // ctrl+scroll with the same handler.
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return
      event.preventDefault()
      if (Math.abs(event.deltaY) < 1) return
      nudgeZoom(event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP)
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('wheel', onWheel)
    }
  }, [nudgeZoom, resetZoom])

  return {
    theme,
    themeChoice: prefs.theme,
    zoom,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    zoomStep: ZOOM_STEP,
    setZoom,
    nudgeZoom,
    resetZoom,
    setTheme,
    toggleTheme,
  }
}
