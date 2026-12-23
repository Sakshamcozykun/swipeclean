import {
  ArrowRight,
  Eraser,
  FolderPlus,
  Image as ImageIcon,
  ScanLine,
  ShieldCheck,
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
        <div className="eyebrow">
          <ShieldCheck size={14} />
          File cleanup for Windows
        </div>

        <h1>
          A cleaner PC,
          <br />
          <span className="hero-accent">one card at a time.</span>
        </h1>

        <p className="lede">
          Pick folders, a drive, or the whole PC. Swipe left to mark clutter, right to keep it.
          Nothing leaves until you confirm.
        </p>

        <div className="welcome-actions">
          <button type="button" className="button button-primary" onClick={onStartScan}>
            <ScanLine size={18} />
            {hasFolders ? 'Start scan' : 'Set up a scan'}
            <ArrowRight size={17} className="button-arrow" />
          </button>
          <button type="button" className="button button-ghost" onClick={onPickFolders}>
            <FolderPlus size={17} />
            {hasFolders ? 'Add folders' : 'Choose folders'}
          </button>
        </div>

        {hasFolders && (
          <div className="ready-strip">
            <span className="ready-dot" />
            <span>
              Ready: <strong>{folders.length}</strong>{' '}
              folder{folders.length === 1 ? '' : 's'}:
            </span>
            <span className="ready-names">
              {folders.slice(0, 3).map((folder) => basename(folder)).join(' · ')}
              {folders.length > 3 ? ` · +${folders.length - 3}` : ''}
            </span>
          </div>
        )}

        <div className="safety-pill">
          <ShieldCheck size={15} />
          <span>Nothing is deleted until you confirm.</span>
        </div>

        <div className="quick-clean">
          <span className="quick-clean-icon">
            <Eraser size={18} />
          </span>
          <div className="quick-clean-copy">
            <strong>Quick clean</strong>
            <p>Clear temp files, browser caches, shaders, and crash reports.</p>
          </div>
          <button type="button" className="quick-clean-button" onClick={onAutoClean}>
            Review
            <ArrowRight size={14} />
          </button>
        </div>

        <div className="steps">
          <div className="step">
            <span className="step-number">01</span>
            <div>
              <strong>Choose what to scan</strong>
              <p>Pick folders, a drive, or the whole PC.</p>
            </div>
          </div>
          <div className="step">
            <span className="step-number">02</span>
            <div>
              <strong>Swipe through the deck</strong>
              <p>Left marks, right keeps. Folder packs stay or go together.</p>
            </div>
          </div>
          <div className="step">
            <span className="step-number">03</span>
            <div>
              <strong>Review before deleting</strong>
              <p>Confirm the list first. Reviewed files are skipped next time.</p>
            </div>
          </div>
        </div>
      </div>

      <div className="welcome-visual" aria-hidden="true">
        <div className="showcase-wrap">
          <div className="showcase-stack">
            <div className="showcase-card showcase-card-back" />
            <div className="showcase-card showcase-card-mid" />
            <article className="showcase-card showcase-card-front">
              <header className="showcase-topline">
                <span className="mini-chip">
                  <ImageIcon size={13} />
                  Image
                </span>
                <span className="mini-size">11.9 MB</span>
              </header>

              <h3 className="showcase-title">Screenshot 2024-11-03 at 21.14.png</h3>
              <p className="showcase-path">Downloads / Screenshots</p>

              <dl className="showcase-facts">
                <div>
                  <dt>Last changed</dt>
                  <dd>1 yr ago</dd>
                </div>
                <div>
                  <dt>Duplicate copies</dt>
                  <dd>2 found</dd>
                </div>
                <div>
                  <dt>File type</dt>
                  <dd>PNG image</dd>
                </div>
              </dl>

              <span className="showcase-stamp">Marked</span>

              <footer className="showcase-foot">
                <span>&larr; Mark</span>
                <span>Keep &rarr;</span>
              </footer>
            </article>
          </div>
          <div className="showcase-index">
            <span>Card 3 of 8</span>
            <span>Deck preview</span>
          </div>
        </div>
      </div>
    </section>
  )
}
