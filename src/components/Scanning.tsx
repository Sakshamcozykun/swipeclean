import { StopCircle } from 'lucide-react'
import type { ScanProgress } from '../types'
import { basename, formatNumber } from '../lib/format'

interface ScanningProps {
  folders: string[]
  progress: ScanProgress | null
  cancelling: boolean
  onCancel: () => void
}

export function Scanning({ folders, progress, cancelling, onCancel }: ScanningProps) {
  const phase = progress?.phase ?? 'walking'
  const scanned = progress?.scanned ?? 0
  const foldersScanned = progress?.foldersScanned ?? 0
  const skipped = progress?.skipped ?? 0
  const total = progress?.total ?? 0

  const phaseLabel = {
    walking: 'Scanning',
    analyzing: 'Analyzing',
    sorting: 'Building deck',
    done: 'Ready',
  }[phase]

  const title = {
    walking: 'Scanning folders…',
    analyzing: 'Checking files…',
    sorting: 'Building the deck…',
    done: 'Deck ready.',
  }[phase]

  const copy = {
    walking: 'Reading the locations you chose.',
    analyzing: 'Checking sizes, dates, and duplicates.',
    sorting: 'Picking the best cards for review.',
    done: 'Dealing the first card…',
  }[phase]

  const progressPercent =
    phase === 'walking'
      ? Math.min(88, 5 + (scanned / 40_000) * 83)
      : phase === 'analyzing'
        ? 88 + (total > 0 ? (scanned / total) * 11 : 0)
        : 100

  return (
    <section className="scanning" aria-live="polite">
      <div className="eyebrow">
        <span className="status-dot" />
        {phaseLabel}
      </div>
      <h1>{title}</h1>
      <p className="scanning-subtitle">{copy}</p>

      <div className="scan-panel">
        <div className="scan-path" title={progress?.currentPath}>
          {progress?.currentPath ? progress.currentPath : 'Preparing folders…'}
        </div>

        <div className="scan-meter">
          <div className="scan-meter-label">
            <span>{phase === 'walking' ? 'Scanning' : 'Processing'}</span>
            <span>
              {phase === 'analyzing' || phase === 'sorting'
                ? `${formatNumber(scanned)}${total ? ` / ${formatNumber(total)}` : ''}`
                : `${formatNumber(scanned)} files found`}
            </span>
          </div>
          <div
            className="scan-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progressPercent)}
          >
            <span style={{ width: `${progressPercent}%` }} />
          </div>
        </div>

        <div className="scan-stats">
          <div>
            <strong>{formatNumber(scanned)}</strong>
            <span>files scanned</span>
          </div>
          <div>
            <strong>{formatNumber(foldersScanned)}</strong>
            <span>folders opened</span>
          </div>
          <div>
            <strong>{formatNumber(skipped)}</strong>
            <span>safety skips</span>
          </div>
        </div>
      </div>

      {folders.length > 0 && (
        <div className="scan-folders">
          {folders.slice(0, 4).map((folder) => (
            <span key={folder}>{basename(folder)}</span>
          ))}
          {folders.length > 4 && <span>+{folders.length - 4}</span>}
        </div>
      )}

      <button
        type="button"
        className="button button-quiet scan-cancel"
        onClick={onCancel}
        disabled={cancelling}
      >
        <StopCircle size={16} />
        {cancelling ? 'Stopping…' : 'Cancel scan'}
      </button>
    </section>
  )
}
