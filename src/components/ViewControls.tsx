import { Minus, Moon, Plus, Sun } from 'lucide-react'
import type { CSSProperties } from 'react'
import { zoomLabel, type ResolvedTheme } from '../lib/ui-prefs'

interface ViewControlsProps {
  theme: ResolvedTheme
  zoom: number
  minZoom: number
  maxZoom: number
  zoomStep: number
  onToggleTheme: () => void
  onZoomChange: (zoom: number) => void
  onZoomIn: () => void
  onZoomOut: () => void
  onZoomReset: () => void
}

export function ViewControls({
  theme,
  zoom,
  minZoom,
  maxZoom,
  zoomStep,
  onToggleTheme,
  onZoomChange,
  onZoomIn,
  onZoomOut,
  onZoomReset,
}: ViewControlsProps) {
  const nextTheme = theme === 'dark' ? 'light' : 'dark'
  const fill = `${Math.round(((zoom - minZoom) / (maxZoom - minZoom)) * 100)}%`

  return (
    <div className="view-controls">
      <button
        type="button"
        className="icon-button"
        onClick={onToggleTheme}
        title={`Switch to ${nextTheme} mode`}
        aria-label={`Switch to ${nextTheme} mode`}
      >
        {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
      </button>

      <div className="zoom-control">
        <button
          type="button"
          className="zoom-button"
          onClick={onZoomOut}
          disabled={zoom <= minZoom}
          aria-label="Zoom out"
          title="Zoom out (Ctrl+-)"
        >
          <Minus size={13} />
        </button>
        <input
          className="zoom-slider"
          type="range"
          min={minZoom}
          max={maxZoom}
          step={zoomStep}
          value={zoom}
          style={{ '--fill': fill } as CSSProperties}
          onChange={(event) => onZoomChange(Number(event.target.value))}
          aria-label="Interface zoom"
        />
        <button
          type="button"
          className="zoom-button"
          onClick={onZoomIn}
          disabled={zoom >= maxZoom}
          aria-label="Zoom in"
          title="Zoom in (Ctrl++)"
        >
          <Plus size={13} />
        </button>
        <button
          type="button"
          className="zoom-value"
          onClick={onZoomReset}
          title="Reset zoom (Ctrl+0)"
        >
          {zoomLabel(zoom)}
        </button>
      </div>
    </div>
  )
}
