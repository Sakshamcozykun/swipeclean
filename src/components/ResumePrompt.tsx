import { Archive, Clock3, Loader2, Play, ShieldCheck, Trash2 } from 'lucide-react'
import type { SprintSession } from '../types'
import { formatNumber } from '../lib/format'

interface ResumePromptProps {
  session: SprintSession
  busy: boolean
  onResume: () => void
  onDiscard: () => void
}

function whenLabel(timestamp: number): string {
  const diff = Math.max(0, Date.now() - timestamp)
  const minutes = Math.round(diff / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.round(hours / 24)
  return `${days} day${days === 1 ? '' : 's'} ago`
}

export function ResumePrompt({ session, busy, onResume, onDiscard }: ResumePromptProps) {
  const reviewed = session.decisions.filter(Boolean).length
  const marked = session.decisions.filter((decision) => decision === 'trash').length
  const remaining = Math.max(0, session.queue.length - session.index)
  const zipMode = session.settings.destination === 'zip'

  return (
    <div className="setup-backdrop resume-backdrop" role="dialog" aria-modal="true" aria-label="Resume the last sprint">
      <div className="resume-card">
        <header className="resume-head">
          <span className="resume-icon">
            <Clock3 size={22} />
          </span>
          <div>
            <div className="eyebrow accent">Unsaved sprint</div>
            <h2>Pick up where you left off?</h2>
            <p>
              Last active {whenLabel(session.savedAt)}. Nothing was deleted — your decisions are
              still waiting for a final check.
            </p>
          </div>
        </header>

        <div className="resume-facts">
          <div>
            <strong>{formatNumber(reviewed)}</strong>
            <span>reviewed of {formatNumber(session.queue.length)}</span>
          </div>
          <div>
            <strong>{formatNumber(marked)}</strong>
            <span>{zipMode ? 'marked for archive' : 'marked for delete'}</span>
          </div>
          <div>
            <strong>{formatNumber(remaining)}</strong>
            <span>cards left</span>
          </div>
        </div>

        <p className="resume-safety">
          <ShieldCheck size={14} />
          <span>
            Resuming restores the deck and your marks. Items are re-checked against the disk before
            anything leaves. Starting fresh closes this sprint without touching any files.
          </span>
        </p>

        <footer className="resume-foot">
          <button
            type="button"
            className="button button-quiet"
            onClick={onDiscard}
            disabled={busy}
          >
            {zipMode ? <Archive size={15} /> : <Trash2 size={15} />}
            Start fresh
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={onResume}
            disabled={busy}
          >
            {busy ? <Loader2 size={17} className="spin" /> : <Play size={17} />}
            Resume sprint
          </button>
        </footer>
      </div>
    </div>
  )
}
