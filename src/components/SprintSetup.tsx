import { useEffect, useState } from 'react'
import {
  Archive,
  ArrowRight,
  ArrowUpDown,
  CalendarDays,
  Check,
  FileType2,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Layers3,
  Lock,
  Ruler,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type {
  DiscardDestination,
  DriveInfo,
  FileCategory,
  ScanScope,
  ScanSettings,
} from '../types'
import { AGE_OPTIONS, MIN_SIZE_OPTIONS, SORT_OPTIONS } from '../lib/storage'
import { basename, formatBytes } from '../lib/format'

interface SprintSetupProps {
  open: boolean
  folders: string[]
  drives: DriveInfo[]
  initial: ScanSettings
  onClose: () => void
  onPickFolders: () => void
  onStart: (settings: ScanSettings) => void
}

const TYPE_OPTIONS: Array<{ id: FileCategory; label: string }> = [
  { id: 'image', label: 'Photos' },
  { id: 'video', label: 'Videos' },
  { id: 'audio', label: 'Audio' },
  { id: 'document', label: 'Documents' },
  { id: 'archive', label: 'Archives' },
  { id: 'installer', label: 'Installers' },
  { id: 'code', label: 'Code' },
  { id: 'other', label: 'Other' },
]

const SCOPE_OPTIONS: Array<{
  id: ScanScope
  label: string
  hint: string
  icon: typeof Folder
}> = [
  {
    id: 'folders',
    label: 'My folders',
    hint: 'Only the folders you picked',
    icon: Folder,
  },
  {
    id: 'device',
    label: 'Full device',
    hint: 'Desktop, Downloads, Docs, Pictures…',
    icon: Layers3,
  },
  {
    id: 'drive',
    label: 'Entire drive',
    hint: 'A whole drive, system files skipped',
    icon: HardDrive,
  },
]

export function SprintSetup({
  open,
  folders,
  drives,
  initial,
  onClose,
  onPickFolders,
  onStart,
}: SprintSetupProps) {
  const [settings, setSettings] = useState<ScanSettings>(initial)

  useEffect(() => {
    if (open) setSettings(initial)
  }, [open, initial])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const patch = (next: Partial<ScanSettings>) => {
    setSettings((current) => ({ ...current, ...next }))
  }

  const toggleType = (id: FileCategory) => {
    setSettings((current) => ({
      ...current,
      categories: current.categories.includes(id)
        ? current.categories.filter((item) => item !== id)
        : [...current.categories, id],
    }))
  }

  const chooseDestination = (destination: DiscardDestination) => {
    patch({ destination })
  }

  const chooseArchive = async () => {
    if (!window.swipeclean) return
    const picked = await window.swipeclean.pickArchivePath(
      settings.archivePath ? basename(settings.archivePath) : undefined,
    )
    if (picked) patch({ archivePath: picked, destination: 'zip' })
  }

  const chosenDrive = drives.find((drive) => drive.path === settings.drive) ?? null
  const scopeReady = settings.scope !== 'folders' || folders.length > 0
  const driveReady = settings.scope !== 'drive' || Boolean(settings.drive)
  const canStart = scopeReady && driveReady

  return (
    <div
      className="setup-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Sprint setup"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="setup-card">
        <header className="setup-head">
          <div>
            <div className="eyebrow accent">
              <Sparkles size={13} />
              Sprint setup
            </div>
            <h2>Set the rules.</h2>
            <p>Pick the hunting ground, the filters, and where the discarded pile lands.</p>
          </div>
          <button
            type="button"
            className="setup-close"
            onClick={onClose}
            aria-label="Close sprint setup"
          >
            <X size={18} />
          </button>
        </header>

        <div className="setup-body">
          <section className="setup-section">
            <div className="setup-heading">
              <span className="setup-step">01</span>
              <div>
                <strong>Where should we look?</strong>
                <small>Sensitive system locations are always skipped.</small>
              </div>
            </div>

            <div className="scope-grid">
              {SCOPE_OPTIONS.map((option) => {
                const Icon = option.icon
                const active = settings.scope === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    className={`scope-option${active ? ' is-active' : ''}`}
                    onClick={() => patch({ scope: option.id })}
                    aria-pressed={active}
                  >
                    <span className="scope-icon">
                      <Icon size={18} />
                    </span>
                    <strong>{option.label}</strong>
                    <small>{option.hint}</small>
                    {active && (
                      <span className="scope-check">
                        <Check size={11} />
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            {settings.scope === 'folders' && (
              <div className="setup-scope-detail">
                {folders.length === 0 ? (
                  <p className="setup-empty">
                    No folders yet. Add at least one folder to sweep.
                  </p>
                ) : (
                  <div className="setup-folder-chips">
                    {folders.map((folder) => (
                      <span key={folder} title={folder}>
                        <Folder size={11} />
                        {basename(folder)}
                      </span>
                    ))}
                  </div>
                )}
                <button type="button" className="setup-inline-button" onClick={onPickFolders}>
                  <FolderPlus size={14} />
                  {folders.length === 0 ? 'Choose folders' : 'Add or change folders'}
                </button>
              </div>
            )}

            {settings.scope === 'device' && (
              <p className="setup-scope-note">
                <ShieldCheck size={14} />
                Sweeps your standard user folders on every fixed drive. AppData, Program Files,
                and Windows are never touched.
              </p>
            )}

            {settings.scope === 'drive' && (
              <div className="setup-drive-row">
                <label className="setup-label" htmlFor="drive-select">
                  Drive
                </label>
                <select
                  id="drive-select"
                  className="setup-select"
                  value={settings.drive ?? ''}
                  onChange={(event) => patch({ drive: event.target.value || null })}
                >
                  <option value="">Choose a drive…</option>
                  {drives.map((drive) => (
                    <option key={drive.path} value={drive.path}>
                      {drive.label} · {formatBytes(drive.free)} free
                    </option>
                  ))}
                </select>
                {drives.length === 0 && (
                  <small className="setup-select-hint">No fixed drives were found.</small>
                )}
                {chosenDrive && (
                  <small className="setup-select-hint">
                    {formatBytes(chosenDrive.free)} free of {formatBytes(chosenDrive.total)}.
                    Windows, Program Files, ProgramData, and AppData are skipped.
                  </small>
                )}
              </div>
            )}
          </section>

          <section className="setup-section">
            <div className="setup-heading">
              <span className="setup-step">02</span>
              <div>
                <strong>What should surface?</strong>
                <small>Leave everything empty to see the whole spread.</small>
              </div>
            </div>

            <div className="filter-group">
              <span className="filter-label">
                <FileType2 size={13} />
                File types
              </span>
              <div className="chip-row">
                <button
                  type="button"
                  className={`filter-chip${settings.categories.length === 0 ? ' is-active' : ''}`}
                  onClick={() => patch({ categories: [] })}
                >
                  All types
                </button>
                {TYPE_OPTIONS.map((type) => {
                  const active = settings.categories.includes(type.id)
                  return (
                    <button
                      key={type.id}
                      type="button"
                      className={`filter-chip${active ? ' is-active' : ''}`}
                      onClick={() => toggleType(type.id)}
                      aria-pressed={active}
                    >
                      {type.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="setup-filter-row">
              <div className="filter-group">
                <span className="filter-label">
                  <Ruler size={13} />
                  Minimum size
                </span>
                <select
                  className="setup-select"
                  value={settings.minBytes}
                  onChange={(event) => patch({ minBytes: Number(event.target.value) })}
                >
                  {MIN_SIZE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="filter-group">
                <span className="filter-label">
                  <CalendarDays size={13} />
                  Last touched
                </span>
                <select
                  className="setup-select"
                  value={settings.olderThanDays}
                  onChange={(event) => patch({ olderThanDays: Number(event.target.value) })}
                >
                  {AGE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="filter-group">
                <span className="filter-label">
                  <ArrowUpDown size={13} />
                  Deck order
                </span>
                <select
                  className="setup-select"
                  value={settings.sortBy}
                  onChange={(event) =>
                    patch({ sortBy: event.target.value as ScanSettings['sortBy'] })
                  }
                >
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="setup-section">
            <div className="setup-heading">
              <span className="setup-step">03</span>
              <div>
                <strong>Where does discarded material go?</strong>
                <small>You choose this at the start of every sprint.</small>
              </div>
            </div>

            <div className="destination-grid">
              <button
                type="button"
                className={`destination-option${settings.destination === 'recycle' ? ' is-active' : ''}`}
                onClick={() => chooseDestination('recycle')}
                aria-pressed={settings.destination === 'recycle'}
              >
                <span className="destination-icon">
                  <Trash2 size={19} />
                </span>
                <span>
                  <strong>Recycle Bin</strong>
                  <small>Recoverable in Windows. The safe default.</small>
                </span>
                {settings.destination === 'recycle' && (
                  <span className="destination-check">
                    <Check size={12} />
                  </span>
                )}
              </button>

              <button
                type="button"
                className={`destination-option${settings.destination === 'zip' ? ' is-active' : ''}`}
                onClick={() => chooseDestination('zip')}
                aria-pressed={settings.destination === 'zip'}
              >
                <span className="destination-icon">
                  <Archive size={19} />
                </span>
                <span>
                  <strong>ZIP archive</strong>
                  <small>Pack the discarded pile into one .zip file.</small>
                </span>
                {settings.destination === 'zip' && (
                  <span className="destination-check">
                    <Check size={12} />
                  </span>
                )}
              </button>
            </div>

            {settings.destination === 'zip' && (
              <div className="archive-row">
                <span className="archive-icon">
                  <Archive size={16} />
                </span>
                <span className="archive-copy">
                  <strong>{settings.archivePath ? basename(settings.archivePath) : 'No archive chosen yet'}</strong>
                  <small title={settings.archivePath ?? undefined}>
                    {settings.archivePath
                      ? settings.archivePath
                      : 'Pick where the .zip should live before starting.'}
                  </small>
                </span>
                <button type="button" className="setup-inline-button" onClick={() => void chooseArchive()}>
                  <FolderOpen size={14} />
                  {settings.archivePath ? 'Change' : 'Choose'}
                </button>
              </div>
            )}

            <p className="setup-note">
              <Lock size={13} />
              <span>
                Game, app, and project folders are shown as <strong>folder packs</strong>. Every
                file inside stays or goes together — you can’t pick them apart.
              </span>
            </p>
            <p className="setup-note">
              <ShieldCheck size={13} />
              <span>
                Files you already judged are remembered in a <strong>.swipeclean</strong> ledger
                (inside each folder, or app data for a drive sweep), so the next sprint skips them.
              </span>
            </p>
          </section>
        </div>

        <footer className="setup-foot">
          <button type="button" className="button button-quiet" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => onStart(settings)}
            disabled={!canStart}
          >
            <ScanLine size={17} />
            Start sweep
            <ArrowRight size={16} className="button-arrow" />
          </button>
        </footer>
      </div>
    </div>
  )
}
