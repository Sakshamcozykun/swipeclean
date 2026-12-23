import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Check,
  FolderOpen,
  Loader2,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import type {
  DecisionAction,
  DiscardDestination,
  ScannedFile,
  SessionStats,
} from '../types'
import { formatBytes, formatNumber } from '../lib/format'

interface ReviewProps {
  queue: ScannedFile[]
  decisions: DecisionAction[]
  destination: DiscardDestination
  stats: SessionStats
  busy: boolean
  error: string | null
  canGoBack: boolean
  onToggle: (position: number) => void
  onReveal: (file: ScannedFile) => void
  onConfirm: () => void
  onBack: () => void
  onAbandon: () => void
}

interface RowProps {
  file: ScannedFile
  decision: DecisionAction
  busy: boolean
  position: number
  onToggle: (position: number) => void
  onReveal: (file: ScannedFile) => void
}

function ReviewRow({ file, decision, busy, position, onToggle, onReveal }: RowProps) {
  const marked = decision === 'trash'

  return (
    <li className={`review-row${marked ? ' is-marked' : ' is-kept'}`}>
      <span className={`review-row-stamp ${marked ? 'is-marked' : 'is-kept'}`}>
        {marked ? 'Marked' : 'Kept'}
      </span>
      <span className="review-row-copy">
        <strong title={file.name}>{file.name}</strong>
        <small title={file.relativePath}>
          {file.rootName} / {file.relativePath}
          {file.isFolder ? ` · ${formatNumber(file.fileCount ?? 0)} files together` : ''}
        </small>
      </span>
      <span className="review-row-side">
        <span className="review-row-size">{formatBytes(file.size)}</span>
        <span className="review-row-actions">
          <button
            type="button"
            className="review-row-reveal"
            onClick={() => onReveal(file)}
            disabled={busy}
            aria-label={`Show ${file.name} in Explorer`}
            title="Show in Explorer"
          >
            <FolderOpen size={15} />
          </button>
          <button
            type="button"
            className="review-row-toggle"
            onClick={() => onToggle(position)}
            disabled={busy}
            aria-label={marked ? `Keep ${file.name} instead` : `Mark ${file.name} for deletion instead`}
            title={marked ? 'Keep instead' : 'Delete instead'}
          >
            {marked ? 'Keep instead' : 'Delete instead'}
          </button>
        </span>
      </span>
    </li>
  )
}

export function Review({
  queue,
  decisions,
  destination,
  stats,
  busy,
  error,
  canGoBack,
  onToggle,
  onReveal,
  onConfirm,
  onBack,
  onAbandon,
}: ReviewProps) {
  const [armed, setArmed] = useState(false)
  const zipMode = destination === 'zip'

  const marked: { file: ScannedFile; position: number }[] = []
  const kept: { file: ScannedFile; position: number }[] = []
  for (let position = 0; position < queue.length; position += 1) {
    const decision = decisions[position]
    const file = queue[position]
    if (!decision || !file) continue
    if (decision === 'trash') marked.push({ file, position })
    else kept.push({ file, position })
  }
  const unreviewed = Math.max(0, queue.length - decisions.filter(Boolean).length)

  useEffect(() => {
    setArmed(false)
  }, [decisions])

  const markedBytes = marked.reduce((total, entry) => total + entry.file.size, 0)
  const actionLabel = zipMode ? 'archive and remove' : 'delete'

  return (
    <section className="review">
      <header className="review-head">
        <div className="review-heading">
          <div className="eyebrow">
            <span className="status-dot" />
            Final check
          </div>
          <h1>Nothing is deleted yet.</h1>
          <p>
            Check your calls, then confirm below to {actionLabel} marked items.
          </p>
        </div>

        <div className="review-metrics" aria-label="Review totals">
          <div className="review-metric is-marked">
            <small>Marked for {zipMode ? 'archive' : 'delete'}</small>
            <strong>{formatNumber(stats.trashed)}</strong>
          </div>
          <div className="review-metric">
            <small>Kept</small>
            <strong>{formatNumber(stats.kept)}</strong>
          </div>
          <div className="review-metric">
            <small>{zipMode ? 'Archive size' : 'Space to reclaim'}</small>
            <strong>{formatBytes(markedBytes)}</strong>
          </div>
        </div>
      </header>

      <div className="review-lists">
        <section className="review-list" aria-labelledby="review-marked">
          <div className="review-list-head">
            <h2 id="review-marked">Marked for {zipMode ? 'archive' : 'delete'}</h2>
            <span>{formatNumber(marked.length)}</span>
          </div>
          {marked.length === 0 ? (
            <p className="review-empty">
              Nothing marked. Finish review to close.
            </p>
          ) : (
            <ul>
              {marked.map(({ file, position }) => (
                <ReviewRow
                  key={file.id}
                  file={file}
                  decision="trash"
                  position={position}
                  busy={busy}
                  onToggle={onToggle}
                  onReveal={onReveal}
                />
              ))}
            </ul>
          )}
        </section>

        {kept.length > 0 && (
          <section className="review-list review-list-kept" aria-labelledby="review-kept">
            <div className="review-list-head">
              <h2 id="review-kept">Kept</h2>
              <span>{formatNumber(kept.length)}</span>
            </div>
            <ul>
              {kept.map(({ file, position }) => (
                <ReviewRow
                  key={file.id}
                  file={file}
                  decision="keep"
                  position={position}
                  busy={busy}
                  onToggle={onToggle}
                  onReveal={onReveal}
                />
              ))}
            </ul>
          </section>
        )}
      </div>

      {unreviewed > 0 && (
        <p className="review-note">
          <AlertTriangle size={14} />
          {formatNumber(unreviewed)} card{unreviewed === 1 ? '' : 's'} not reviewed. They stay
          where they are.
        </p>
      )}

      {zipMode && marked.length > 0 && (
        <p className="review-note is-tip">
          <Archive size={14} />
          ZIP seals first, then originals are removed. If sealing fails, nothing is deleted.
        </p>
      )}

      {error && (
        <p className="review-error">
          <AlertTriangle size={15} />
          {error}
        </p>
      )}

      <footer className="review-foot">
        {busy ? (
          <div className="review-busy">
            <Loader2 size={18} />
            <div>
              <strong>{zipMode ? 'Sealing the archive…' : 'Removing marked items…'}</strong>
              <span>Keep the app open.</span>
            </div>
          </div>
        ) : (
          <>
            <div className="review-foot-side">
              <button type="button" className="button button-quiet" onClick={onAbandon}>
                Keep everything
              </button>
              {canGoBack && (
                <button type="button" className="button button-quiet" onClick={onBack}>
                  <ArrowLeft size={15} />
                  Back to deck
                </button>
              )}
            </div>

            <div className="review-foot-main">
              {armed && marked.length > 0 && (
                <span className="review-armed">
                  {formatNumber(marked.length)} item{marked.length === 1 ? '' : 's'} will be{' '}
                  {zipMode
                    ? 'archived and the originals removed'
                    : 'deleted permanently'}
                  .
                </span>
              )}
              <button
                type="button"
                className={`button ${marked.length === 0 ? 'button-primary' : 'button-danger'}`}
                onClick={() => {
                  if (armed || marked.length === 0) {
                    onConfirm()
                  } else {
                    setArmed(true)
                  }
                }}
              >
                {armed ? (
                  <>
                    <AlertTriangle size={16} />
                    Yes, {actionLabel} {formatNumber(marked.length)}
                  </>
                ) : marked.length === 0 ? (
                  <>
                    <Check size={17} />
                    Finish review
                  </>
                ) : (
                  <>
                    {zipMode ? <Archive size={17} /> : <Trash2 size={17} />}
                    {zipMode ? 'Archive' : 'Delete'} {formatNumber(marked.length)} item
                    {marked.length === 1 ? '' : 's'}
                  </>
                )}
              </button>
              {armed && (
                <button
                  type="button"
                  className="button button-quiet"
                  onClick={() => setArmed(false)}
                >
                  <RotateCcw size={14} />
                  Not yet
                </button>
              )}
            </div>
          </>
        )}
      </footer>
    </section>
  )
}
