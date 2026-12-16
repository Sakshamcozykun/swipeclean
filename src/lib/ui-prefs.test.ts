import { describe, expect, it } from 'vitest'
import { DEFAULT_ZOOM, MAX_ZOOM, MIN_ZOOM, clampZoom, resolveTheme, zoomLabel } from './ui-prefs'

describe('clampZoom', () => {
  it('keeps zoom on the slider steps so buttons and drags agree', () => {
    expect(clampZoom(1.034)).toBe(1.05)
    expect(clampZoom(1.024)).toBe(1)
  })

  it('clamps to the supported range', () => {
    expect(clampZoom(0)).toBe(MIN_ZOOM)
    expect(clampZoom(9)).toBe(MAX_ZOOM)
  })

  it('falls back to the default for junk input', () => {
    expect(clampZoom(Number.NaN)).toBe(DEFAULT_ZOOM)
    expect(clampZoom(Number.POSITIVE_INFINITY)).toBe(DEFAULT_ZOOM)
  })
})

describe('resolveTheme', () => {
  it('follows the system preference only when asked to', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
})

describe('zoomLabel', () => {
  it('reads as a percentage of the stepped zoom', () => {
    expect(zoomLabel(1)).toBe('100%')
    expect(zoomLabel(1.33)).toBe('135%')
    expect(zoomLabel(0.8)).toBe('80%')
  })
})
