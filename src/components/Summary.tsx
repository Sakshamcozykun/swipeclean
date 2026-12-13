import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CalendarCheck2,
  Eraser,
  Flame,
  FolderPlus,
  HardDrive,
  Recycle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trophy,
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
    ? 'Nothing worth flagging.'
    : keptOnly
      ? 'A tidy call.'
      : `${formatBytes(session.bytes)} lighter.`

  const description = empty
    ? `We scanned ${formatNumber(meta?.scannedFiles ?? 0)} files across ${formatNumber(
        meta?.foldersScanned ?? 0,
      )} folders and didn't find anything that needed a second look.`
    : keptOnly
      ? `You reviewed ${formatNumber(session.reviewed)} items and kept every single one. No space reclaimed — but no regrets either.`
      : zipMode
        ? archiveFailed
          ? `You cleared ${formatNumber(session.trashed)} item${
              session.trashed === 1 ? '' : 's'
            }, but the archive could not be sealed. The originals were left untouched.`
          : `You packed ${formatNumber(session.trashed)} item${
              session.trashed === 1 ? '' : 's'
            } into a ZIP archive. Originals were removed once the archive was sealed.`
        : `You sent ${formatNumber(session.trashed)} item${
            session.trashed === 1 ? '' : 's'
          } to the Recycle Bin. They're recoverable there if you change your mind.`

  return (
    <section className="summary">
      <div className="summary-hero">
        <div className="summary-badge">
          {empty ? (
            <Sparkles size={30} />
          ) : keptOnly ? (
            <ShieldCheck size={30} />
          ) : zipMode ? (
            <Archive size={30} />
          ) : (
            <Trophy size={30} />
          )}
        </div>
        <div className="eyebrow accent">
          <span className="live-dot" />
          Sweep complete
        </div>
        <h1>{headline}</h1>
        <p>{description}</p>
      </div>

      {!empty && (
        <div className="summary-stats">
          <div className="summary-stat">
            <span className="summary-stat-icon trash">
              {zipMode ? <Archive size={18} /> : <Recycle size={18} />}
            </span>
            <strong>{formatNumber(session.trashed)}</strong>
            <span>{zipMode ? 'items packed' : 'items recycled'}</span>
          </div>

          <div className="summary-stat">
            <span className="summary-stat-icon space">
              <HardDrive size={18} />
            </span>
            <strong>{formatBytes(session.bytes)}</strong>
            <span>space reclaimed</span>
          </div>

          <div className="summary-stat">
            <span className="summary-stat-icon combo">
              <Flame size={18} />
            </span>
            <strong>{session.bestCombo}×</strong>
            <span>best combo</span>
          </div>

          <div className="summary-stat">
            <span className="summary-stat-icon xp">
              <Sparkles size={18} />
            </span>
            <strong>+{formatNumber(session.xp)}</strong>
            <span>XP earned</span>
          </div>
        </div>
      )}

      <div className="summary-notes">
        <div className="summary-note">
          <CalendarCheck2 size={16} />
          <span>
            Daily quest <strong>{Math.min(profile.todayTrashed, DAILY_GOAL)}/{DAILY_GOAL}</strong>
            {profile.todayTrashed >= DAILY_GOAL ? ' · complete' : ' · keep going'}
          </span>
        </div>
        <div className="summary-note">
          <Flame size={16} />
          <span>
            <strong>{profile.dayStreak}</strong> day streak · Level {level.level}
          </span>
        </div>
        {meta && (
          <div className="summary-note">
            <Sparkles size={16} />
            <span>
              Reviewed top {formatNumber(meta.shownCandidates)} of{' '}
              {formatNumber(meta.candidateCount)} picks from{' '}
              {formatNumber(meta.scannedFiles)} files
            </span>
          </div>
        )}
        {meta && meta.reviewedSkipped > 0 && (
          <div className="summary-note">
            <ShieldCheck size={16} />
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
            <span> They are still in place:</span>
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
          There were more files than one deck can hold. Run another sweep to surface a fresh
          batch.
        </p>
      )}

      <div className="summary-actions">
        <button type="button" className="button button-primary" onClick={onSweepAgain}>
          <RotateCcw size={17} />
          Sweep again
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

      <div className="summary-folders">
        {folders.slice(0, 4).map((folder) => (
          <span key={folder}>{basename(folder)}</span>
        ))}
        {folders.length > 4 && <span>+{folders.length - 4}</span>}
      </div>

      <p className="summary-safety">
        {zipMode ? <Archive size={14} /> : <ShieldCheck size={14} />}
        {zipMode
          ? 'Keep the ZIP somewhere safe. Originals were removed after sealing.'
          : 'Restore anything from the Windows Recycle Bin.'}
      </p>
    </section>
  )
}
