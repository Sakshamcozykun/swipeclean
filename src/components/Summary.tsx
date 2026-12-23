import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Eraser,
  FolderPlus,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react'
import type {
  Profile,
  ScanMeta,
  SessionCommitResult,
  SessionStats,
  SprintFinishResult,
} from '../types'
import { basename, formatBytes, formatNumber, levelInfo } from '../lib/format'
import { DAILY_GOAL } from '../lib/storage'

interface SummaryProps {
  session: SessionStats
  profile: Profile
  meta: ScanMeta | null
  folders: string[]
  archive: SprintFinishResult | null
  commit: SessionCommitResult | null
  onSweepAgain: () => void
  onChooseFolders: () => void
  onAutoClean: () => void
}

export function Summary({
  session,
  profile,
  meta,
  folders,
  archive,
  commit,
  onSweepAgain,
  onChooseFolders,
  onAutoClean,
}: SummaryProps) {
  const empty = session.reviewed === 0 && (meta?.shownCandidates ?? 0) === 0
  const keptOnly = session.reviewed > 0 && session.trashed === 0
  const level = levelInfo(profile.xp)
  const zipMode = meta?.destination === 'zip'
  const archivePath =
    archive?.archivePath ?? (session.trashed > 0 ? (meta?.archivePath ?? null) : null)
  const archiveFailed = zipMode && archive !== null && !archive.ok
  const failedItems = (commit?.results ?? []).filter((entry) => !entry.ok)

  const headline = empty
    ? 'No clutter found.'
    : keptOnly
      ? 'Everything stayed.'
      : `${formatBytes(session.bytes)} cleared.`

  const description = empty
    ? `Scanned ${formatNumber(meta?.scannedFiles ?? 0)} files across ${formatNumber(
        meta?.foldersScanned ?? 0,
      )} folders. Nothing needed a second look.`
    : keptOnly
      ? `Reviewed ${formatNumber(session.reviewed)} items, kept them all. Nothing was deleted.`
      : zipMode
        ? archiveFailed
          ? `Tried to archive ${formatNumber(session.trashed)} item${
              session.trashed === 1 ? '' : 's'
            }, but sealing failed. Every original is still in place.`
          : `${formatNumber(session.trashed)} item${
              session.trashed === 1 ? '' : 's'
            } packed into a ZIP. Originals were removed after sealing.`
        : `${formatNumber(session.trashed)} item${
            session.trashed === 1 ? '' : 's'
          } sent to the Recycle Bin. You can restore them anytime.`

  return (
    <section className="summary">
      <article className="summary-sheet">
        <header className="summary-hero">
          <div className="summary-hero-copy">
            <div className="eyebrow">Scan complete</div>
            <h1>{headline}</h1>
            <p>{description}</p>
          </div>
          <div className="summary-badge" aria-hidden="true">
            Reviewed
          </div>
        </header>

        {!empty && (
          <div className="summary-stats">
            <div className="summary-stat summary-stat-total">
              <span className="summary-stat-label">Space reclaimed</span>
              <strong>{formatBytes(session.bytes)}</strong>
            </div>
            <div className="summary-stat">
              <span className="summary-stat-label">{zipMode ? 'Items packed' : 'Items recycled'}</span>
              <strong>{formatNumber(session.trashed)}</strong>
            </div>
            <div className="summary-stat">
              <span className="summary-stat-label">Best combo</span>
              <strong>{session.bestCombo}×</strong>
            </div>
            <div className="summary-stat">
              <span className="summary-stat-label">XP earned</span>
              <strong>+{formatNumber(session.xp)}</strong>
            </div>
          </div>
        )}

        <div className="summary-notes">
          <div className="summary-note">
            <span>
              Daily goal <strong>{Math.min(profile.todayTrashed, DAILY_GOAL)}/{DAILY_GOAL}</strong>
              {profile.todayTrashed >= DAILY_GOAL ? ' · complete' : ' · in progress'}
            </span>
          </div>
          <div className="summary-note">
            <span>
              <strong>{profile.dayStreak}-day streak</strong> · Level {level.level}
            </span>
          </div>
          {meta && (
            <div className="summary-note">
              <span>
                Reviewed {formatNumber(meta.shownCandidates)} of{' '}
                {formatNumber(meta.candidateCount)} candidates from{' '}
                {formatNumber(meta.scannedFiles)} files
              </span>
            </div>
          )}
          {meta && meta.reviewedSkipped > 0 && (
            <div className="summary-note">
              <span>
                Skipped <strong>{formatNumber(meta.reviewedSkipped)}</strong> already-reviewed
                items
              </span>
            </div>
          )}
        </div>

        {zipMode && archivePath && (
          <p className={`summary-archive${archiveFailed ? ' is-error' : ''}`}>
            <Archive size={14} />
            <span title={archivePath}>
              {archiveFailed ? 'Archive not sealed: ' : 'Archive sealed: '}
              <strong>{basename(archivePath)}</strong>
            </span>
          </p>
        )}

        {failedItems.length > 0 && (
          <div className="summary-failed">
            <p>
              <AlertTriangle size={15} />
              <strong>
                {formatNumber(failedItems.length)} item
                {failedItems.length === 1 ? '' : 's'} could not be removed
              </strong>
              <span>Still in place:</span>
            </p>
            <ul>
              {failedItems.slice(0, 4).map((entry) => (
                <li key={entry.path} title={entry.error || entry.path}>
                  {entry.name}
                </li>
              ))}
              {failedItems.length > 4 && <li>+{failedItems.length - 4} more</li>}
            </ul>
          </div>
        )}

        {meta && meta.truncated && (
          <p className="summary-truncated">
            More files than one deck holds. Scan again for a fresh batch.
          </p>
        )}

        <div className="summary-actions">
          <button type="button" className="button button-primary" onClick={onSweepAgain}>
            <RotateCcw size={17} />
            Scan again
            <ArrowRight size={17} className="button-arrow" />
          </button>
          <button type="button" className="button button-ghost" onClick={onChooseFolders}>
            <FolderPlus size={17} />
            Change folders
          </button>
          <button type="button" className="button button-ghost" onClick={onAutoClean}>
            <Eraser size={17} />
            Quick clean
          </button>
        </div>

        {folders.length > 0 && (
          <div className="summary-folders">
            {folders.slice(0, 4).map((folder) => (
              <span key={folder}>{basename(folder)}</span>
            ))}
            {folders.length > 4 && <span>+{folders.length - 4}</span>}
          </div>
        )}

        <p className="summary-safety">
          {zipMode ? <Archive size={14} /> : <ShieldCheck size={14} />}
          {zipMode
            ? 'Keep the ZIP safe. Originals were removed after sealing.'
            : 'Removed items can be restored from the Recycle Bin.'}
        </p>
      </article>
    </section>
  )
}
