import type { CSSProperties } from 'react'
import {
  Archive,
  CalendarCheck2,
  Flame,
  Folder,
  FolderPlus,
  Plus,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import type { DiscardDestination, Profile } from '../types'
import { basename, formatNumber, levelInfo, shortPath } from '../lib/format'
import { DAILY_GOAL } from '../lib/storage'

type AppPhase = 'welcome' | 'scanning' | 'deck' | 'review' | 'summary'

interface SidebarProps {
  folders: string[]
  profile: Profile
  phase: AppPhase
  destination: DiscardDestination
  onAddFolder: () => void
  onRemoveFolder: (folder: string) => void
  onToggleSound: () => void
}

export function Sidebar({
  folders,
  profile,
  phase,
  destination,
  onAddFolder,
  onRemoveFolder,
  onToggleSound,
}: SidebarProps) {
  const level = levelInfo(profile.xp)
  const questProgress = Math.min(1, profile.todayTrashed / DAILY_GOAL)
  const questComplete = profile.todayTrashed >= DAILY_GOAL
  const remaining = Math.max(0, DAILY_GOAL - profile.todayTrashed)
  const locked = phase === 'scanning' || phase === 'deck' || phase === 'review'
  const canAdd = folders.length < 12

  return (
    <aside className="sidebar">
      <section className="sidebar-section folders-section" aria-labelledby="folders-heading">
        <div className="section-heading">
          <span id="folders-heading">Your folders</span>
          <span className="section-count">{folders.length}</span>
        </div>

        <div className="folder-list">
          {folders.length === 0 ? (
            <button type="button" className="empty-folders" onClick={onAddFolder}>
              <span className="empty-folder-icon">
                <FolderPlus size={20} />
              </span>
              <span>
                <strong>Pick a folder</strong>
                <small>Downloads, Desktop, that messy one…</small>
              </span>
            </button>
          ) : (
            folders.map((folder) => (
              <div className="folder-row" key={folder} title={folder}>
                <span className="folder-icon">
                  <Folder size={16} />
                </span>
                <span className="folder-copy">
                  <strong>{basename(folder)}</strong>
                  <small>{shortPath(folder, 34)}</small>
                </span>
                <button
                  type="button"
                  className="folder-remove"
                  onClick={() => onRemoveFolder(folder)}
                  disabled={locked}
                  aria-label={`Remove ${basename(folder)}`}
                  title="Remove folder"
                >
                  <X size={14} />
                </button>
              </div>
            ))
          )}
        </div>

        {folders.length > 0 && (
          <button
            type="button"
            className="add-folder-button"
            onClick={onAddFolder}
            disabled={locked || !canAdd}
          >
            <Plus size={15} />
            {canAdd ? 'Add folder' : 'Folder limit reached'}
          </button>
        )}
      </section>

      <section className="daily-card" aria-labelledby="daily-heading">
        <div className="daily-header">
          <span id="daily-heading" className="eyebrow">
            <CalendarCheck2 size={13} />
            Daily quest
          </span>
          <span className={`daily-count${questComplete ? ' is-complete' : ''}`}>
            {profile.todayTrashed}/{DAILY_GOAL}
          </span>
        </div>

        <div className={`streak-row${profile.dayStreak > 0 ? ' is-lit' : ''}`}>
          <span className="streak-flame">
            <Flame size={22} strokeWidth={2.4} />
          </span>
          <span className="streak-number">{profile.dayStreak}</span>
          <span className="streak-label">
            day streak
            <small>{profile.dayStreak > 0 ? 'keep it alive' : 'light the flame'}</small>
          </span>
        </div>

        <div className="daily-progress" role="progressbar" aria-valuenow={profile.todayTrashed} aria-valuemax={DAILY_GOAL}>
          <span style={{ width: `${questProgress * 100}%` }} />
        </div>

        <p className="daily-hint">
          {questComplete ? (
            <>
              <Sparkles size={13} />
              Quest complete. Flame secured.
            </>
          ) : (
            <>
              {remaining} file{remaining === 1 ? '' : 's'} left to keep the flame alive.
            </>
          )}
        </p>
      </section>

      <div className="sidebar-spacer" />

      <section className="player-card" aria-label="Player progress">
        <div
          className="level-ring"
          style={{ '--ring-progress': `${level.progress * 360}deg` } as CSSProperties}
        >
          <span>
            <small>LV</small>
            <strong>{level.level}</strong>
          </span>
        </div>
        <div className="player-copy">
          <div className="player-heading">
            <span>Cleaner</span>
            <span>{formatNumber(profile.xp)} XP</span>
          </div>
          <div className="player-xp" aria-hidden="true">
            <span style={{ width: `${level.progress * 100}%` }} />
          </div>
          <p>{formatNumber(level.nextLevelXp)} XP to level {level.level + 1}</p>
        </div>
      </section>

      <footer className="sidebar-footer">
        <p className="safety-line">
          {destination === 'zip' ? <Archive size={14} /> : <ShieldCheck size={14} />}
          {destination === 'zip'
            ? 'Left swipes are staged for this sprint’s ZIP. Nothing leaves until you confirm.'
            : 'Left swipes are only marked. Nothing is deleted until you confirm.'}
        </p>
        <button
          type="button"
          className="sound-toggle"
          onClick={onToggleSound}
          aria-pressed={profile.soundOn}
        >
          {profile.soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
          Sound {profile.soundOn ? 'on' : 'off'}
        </button>
      </footer>
    </aside>
  )
}
