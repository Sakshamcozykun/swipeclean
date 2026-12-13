import {
  ArrowRight,
  Check,
  Eraser,
  Flame,
  FolderPlus,
  Image as ImageIcon,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { basename } from '../lib/format'

interface WelcomeProps {
  folders: string[]
  onPickFolders: () => void
  onStartScan: () => void
  onAutoClean: () => void
}

export function Welcome({ folders, onPickFolders, onStartScan, onAutoClean }: WelcomeProps) {
  const hasFolders = folders.length > 0

  return (
    <section className="welcome">
      <div className="welcome-copy">
        <div className="eyebrow accent">
          <Sparkles size={14} />
          The declutter arcade
        </div>

        <h1>
          Swipe your
          <br />
          <span className="hero-accent">clutter</span> away.
        </h1>

        <p className="lede">
          Pick folders, a whole drive, or the full device. SwipeClean digs through the pile,
          then serves it up one file at a time. Left marks for delete, right keeps — and nothing
          is removed until you review the list and confirm at the end. Game and app folders are
          handled as all-or-nothing packs.
        </p>

        <div className="welcome-actions">
          <button type="button" className="button button-primary" onClick={onStartScan}>
            <ScanLine size={18} />
            {hasFolders ? 'Start the sweep' : 'Set up a sweep'}
            <ArrowRight size={17} className="button-arrow" />
          </button>
          <button type="button" className="button button-ghost" onClick={onPickFolders}>
            <FolderPlus size={17} />
            {hasFolders ? 'Add folders' : 'Choose folders'}
          </button>
        </div>

        {hasFolders ? (
          <div className="ready-strip">
            <span className="ready-dot" />
            <span>
              Ready to sweep <strong>{folders.length}</strong>{' '}
              folder{folders.length === 1 ? '' : 's'}:
            </span>
            <span className="ready-names">
              {folders.slice(0, 3).map((folder) => basename(folder)).join(' · ')}
              {folders.length > 3 ? ` · +${folders.length - 3}` : ''}
            </span>
          </div>
        ) : (
          <p className="welcome-note">
            No folders picked yet? You can still sweep the full device or an entire drive.
          </p>
        )}

        <div className="safety-pill">
          <ShieldCheck size={15} />
          Mark now, confirm later. Nothing is deleted until you approve the final list.
        </div>

        <div className="quick-clean">
          <span className="quick-clean-icon">
            <Eraser size={18} />
          </span>
          <div className="quick-clean-copy">
            <strong>Quick clean</strong>
            <p>Temp files, browser cache, shader cache, and crash reports in one pass.</p>
          </div>
          <button type="button" className="quick-clean-button" onClick={onAutoClean}>
            Auto clean
            <ArrowRight size={14} />
          </button>
        </div>

        <div className="steps">
          <div className="step">
            <span className="step-number">01</span>
            <div>
              <strong>Set the hunting ground</strong>
              <p>Your folders, the full device, or an entire drive — plus size, type, and age filters.</p>
            </div>
          </div>
          <div className="step">
            <span className="step-number">02</span>
            <div>
              <strong>Swipe the deck</strong>
              <p>Left discards to the Recycle Bin or ZIP. Folder packs stay or go as one unit.</p>
            </div>
          </div>
          <div className="step">
            <span className="step-number">03</span>
            <div>
              <strong>Never judge twice</strong>
              <p>Reviewed files are remembered in a .swipeclean ledger, so future sweeps skip them.</p>
            </div>
          </div>
        </div>
      </div>

      <div className="welcome-visual" aria-hidden="true">
        <div className="hero-glow" />
        <div className="orbit-dot orbit-dot-one" />
        <div className="orbit-dot orbit-dot-two" />

        <div className="showcase-stack">
          <div className="showcase-card showcase-card-back" />
          <div className="showcase-card showcase-card-mid" />
          <article className="showcase-card showcase-card-front">
            <div className="showcase-stamp showcase-stamp-trash">
              <Trash2 size={14} />
              TRASH
            </div>
            <div className="showcase-stamp showcase-stamp-keep">
              <Check size={14} />
              KEEP
            </div>

            <div className="showcase-media">
              <div className="showcase-topline">
                <span className="mini-chip">
                  <ImageIcon size={12} />
                  Photo
                </span>
                <span className="mini-size">4.8 MB</span>
              </div>
              <div className="showcase-art">
                <div className="mock-sun" />
                <div className="mock-mountain mock-mountain-one" />
                <div className="mock-mountain mock-mountain-two" />
                <span className="mock-image-label">IMG_2048</span>
              </div>
            </div>

            <div className="showcase-body">
              <h3>Screenshot 2024-06-18.png</h3>
              <p>Downloads / old screenshots</p>
              <div className="showcase-tags">
                <span>Old screenshot</span>
                <span>Untouched 1+ yr</span>
              </div>
              <div className="showcase-meta">
                <span>4.8 MB</span>
                <span>2 yrs ago</span>
                <span>PNG</span>
              </div>
            </div>
          </article>
        </div>

        <div className="floating-badge floating-streak">
          <span className="badge-fire">
            <Flame size={17} />
          </span>
          <span>
            <strong>7 day streak</strong>
            <small>on fire</small>
          </span>
        </div>

        <div className="floating-badge floating-xp">
          <Sparkles size={16} />
          <strong>+42 XP</strong>
        </div>

        <div className="floating-badge floating-saved">
          <ShieldCheck size={15} />
          <span>
            <strong>Safe by default</strong>
            <small>Recycle Bin or ZIP</small>
          </span>
        </div>
      </div>
    </section>
  )
}
