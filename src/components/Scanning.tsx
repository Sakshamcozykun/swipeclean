import { FileSearch, FolderSearch, Layers3, StopCircle } from 'lucide-react'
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

  const titles = {
    walking: 'Scouting the pile.',
    analyzing: 'Reading the fine print.',
    sorting: 'Stacking your deck.',
    done: 'Deck is ready.',
  }

  const copy = {
    walking: 'Walking your folders and picking up file clues.',
    analyzing: 'Checking sizes, timestamps, duplicates, and suspicious clutter.',
    sorting: 'Ranking the best candidates for a second look.',
    done: 'Dealing the first card…',
  }

  const progressPercent =
    phase === 'walking'
      ? Math.min(88, 5 + (scanned / 40_000) * 83)
      : phase === 'analyzing'
        ? 88 + (total > 0 ? (scanned / total) * 11 : 0)
        : 100

  return (
    <section className="scanning">
      <div className={`radar radar-${phase}`}>
        <span className="radar-ring radar-ring-one" />
        <span className="radar-ring radar-ring-two" />
        <span className="radar-ring radar-ring-three" />
        <span className="radar-sweep" />
        <span className="radar-center">
          {phase === 'walking' ? <FolderSearch size={44} /> : <FileSearch size={44} />}
        </span>
        <span className="radar-chip radar-chip-one">
          <Layers3 size={13} />
          {formatNumber(scanned)} files
        </span>
        <span className="radar-chip radar-chip-two">
          <FolderSearch size={13} />
          {formatNumber(foldersScanned)} folders
        </span>
      </div>

      <div className="eyebrow accent">
        <span className="live-dot" />
        {phase === 'walking'
          ? 'Scanning'
          : phase === 'analyzing'
            ? 'Analyzing'
            : phase === 'sorting'
              ? 'Ranking'
              : 'Ready'}
      </div>

      <h1>{titles[phase]}</h1>
      <p className="scanning-subtitle">{copy[phase]}</p>

      <div className="scan-path" title={progress?.currentPath}>
        {progress?.currentPath ? progress.currentPath : 'Getting the folders ready…'}
      </div>

      <div className="scan-meter">
        <div className="scan-meter-label">
          <span>{phase === 'walking' ? 'Searching' : 'Processing'}</span>
          <span>
            {phase === 'analyzing' || phase === 'sorting'
              ? `${formatNumber(scanned)}${total ? ` / ${formatNumber(total)}` : ''}`
              : `${formatNumber(scanned)} files found`}
          </span>
        </div>
        <div className={`scan-bar${phase === 'walking' ? ' is-live' : ''}`}>
          <span style={{ width: `${progressPercent}%` }} />
        </div>
      </div>

      <div className="scan-stats">
        <div>
          <strong>{formatNumber(scanned)}</strong>
          <span>files seen</span>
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

      <div className="scan-folders">
        {folders.slice(0, 4).map((folder) => (
          <span key={folder}>{basename(folder)}</span>
        ))}
        {folders.length > 4 && <span>+{folders.length - 4}</span>}
      </div>

      <button
        type="button"
        className="button button-quiet scan-cancel"
        onClick={onCancel}
        disabled={cancelling}
      >
        <StopCircle size={16} />
        {cancelling ? 'Stopping…' : 'Cancel sweep'}
      </button>
    </section>
  )
}
