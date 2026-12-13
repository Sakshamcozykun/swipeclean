import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Archive,
  Check,
  ChevronDown,
  ChevronRight,
  Eraser,
  FolderOpen,
  HardDrive,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import type {
  CleanupGroup,
  CleanupGroupId,
  CleanupRunResult,
  CleanupScanResult,
} from '../types'
import { formatBytes, formatNumber } from '../lib/format'

type Stage = 'scanning' | 'ready' | 'cleaning' | 'done' | 'error'

interface AutoCleanProps {
  open: boolean
  onClose: () => void
  onCleaned: (result: CleanupRunResult) => void
}

function shortPath(targetPath: string, max = 58): string {
  if (targetPath.length <= max) return targetPath
  return `…${targetPath.slice(-(max - 1))}`
}

export function AutoClean({ open, onClose, onCleaned }: AutoCleanProps) {
  const [stage, setStage] = useState<Stage>('scanning')
  const [scan, setScan] = useState<CleanupScanResult | null>(null)
  const [run, setRun] = useState<CleanupRunResult | null>(null)
  const [selected, setSelected] = useState<CleanupGroupId[]>([])
  const [expanded, setExpanded] = useState<CleanupGroupId[]>([])
  const [error, setError] = useState<string | null>(null)
  const [inspectError, setInspectError] = useState<string | null>(null)
  const tokenRef = useRef(0)
  const startedRef = useRef(false)

  const beginScan = useCallback(async () => {
    if (!window.swipeclean) {
      setError('Run SwipeClean through Electron to clean junk.')
      setStage('error')
      return
    }

    const token = tokenRef.current + 1
    tokenRef.current = token
    setStage('scanning')
    setScan(null)
    setRun(null)
    setError(null)
    setInspectError(null)
    setExpanded([])
    setSelected([])

    try {
      const result = await window.swipeclean.scanCleanup()
      if (token !== tokenRef.current) return
      if (!result.ok) {
        setError(result.error || 'The junk scan hit a problem.')
        setStage('error')
        return
      }
      setScan(result)
      setSelected((result.groups ?? []).filter((group) => group.files > 0).map((group) => group.id))
      setStage('ready')
    } catch {
      if (token !== tokenRef.current) return
      setError('The junk scan could not finish. Please try again.')
      setStage('error')
    }
  }, [])

  useEffect(() => {
    if (!open) {
      tokenRef.current += 1
      startedRef.current = false
      return
    }
    if (startedRef.current) return
    startedRef.current = true
    void beginScan()
  }, [open, beginScan])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && stage !== 'cleaning') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, stage, onClose])

  if (!open) return null

  const groups = scan?.groups ?? []
  const selectedGroups = groups.filter((group) => selected.includes(group.id))
  const selectedFiles = selectedGroups.reduce((total, group) => total + group.files, 0)
  const selectedBytes = selectedGroups.reduce((total, group) => total + group.bytes, 0)
  const busy = stage === 'scanning' || stage === 'cleaning'

  const inspect = async (targetPath: string) => {
    if (!window.swipeclean) return
    setInspectError(null)
    try {
      const result = await window.swipeclean.revealCleanupPath(targetPath)
      if (!result.ok) {
        setInspectError('That cache folder is no longer available.')
      }
    } catch {
      setInspectError('Could not open that folder.')
    }
  }

  const toggleGroup = (id: CleanupGroupId) => {
    setSelected((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    )
  }

  const toggleExpanded = (id: CleanupGroupId) => {
    setExpanded((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    )
  }

  const handleClean = async () => {
    if (busy || !window.swipeclean || selected.length === 0) return
    const token = tokenRef.current
    setStage('cleaning')
    setError(null)

    try {
      const result = await window.swipeclean.runCleanup(selected)
      if (token !== tokenRef.current) return
      if (!result.ok) {
        setError(result.error || 'The clean could not finish.')
        setStage('error')
        return
      }
      setRun(result)
      setStage('done')
      onCleaned(result)
    } catch {
      if (token !== tokenRef.current) return
      setError('The clean could not finish. Some files may remain.')
      setStage('error')
    }
  }

  const renderGroup = (group: CleanupGroup) => {
    const isOpen = expanded.includes(group.id)
    const isSelected = selected.includes(group.id)
    const targets = group.targets ?? []
    const samples = group.samples ?? []

    return (
      <div className={`auto-group${isSelected ? ' is-selected' : ''}`} key={group.id}>
        <div className="auto-group-row">
          <label className="auto-group-check">
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => toggleGroup(group.id)}
              disabled={busy || group.files === 0}
              aria-label={`Include ${group.label} in the clean`}
            />
            <span>{group.label}</span>
          </label>
          <span className="auto-group-meta">
            {formatNumber(group.files)} files · {formatBytes(group.bytes)}
          </span>
          <button
            type="button"
            className="auto-group-inspect"
            onClick={() => toggleExpanded(group.id)}
            disabled={busy}
            aria-expanded={isOpen}
          >
            {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            Inspect
          </button>
          {targets.length > 0 && (
            <button
              type="button"
              className="auto-group-inspect"
              onClick={() => void inspect(targets[0])}
              disabled={busy}
              title="Open this cache folder in Explorer"
            >
              <FolderOpen size={13} />
              Open
            </button>
          )}
        </div>

        {isOpen && (
          <div className="auto-group-details">
            {targets.map((target) => (
              <button
                type="button"
                className="auto-path"
                key={target}
                title={target}
                onClick={() => void inspect(target)}
                disabled={busy}
              >
                <FolderOpen size={12} />
                <span>{shortPath(target)}</span>
              </button>
            ))}
            {samples.length > 0 && (
              <>
                <span className="auto-samples-label">Sample files that would go:</span>
                {samples.map((sample) => (
                  <button
                    type="button"
                    className="auto-path auto-path-file"
                    key={sample.path}
                    title={sample.path}
                    onClick={() => void inspect(sample.path)}
                    disabled={busy}
                  >
                    <Archive size={12} />
                    <span>{shortPath(sample.path)}</span>
                    <small>{formatBytes(sample.size)}</small>
                  </button>
                ))}
                {group.files > samples.length && (
                  <span className="auto-samples-note">
                    +{formatNumber(group.files - samples.length)} more files inside these folders
                  </span>
                )}
              </>
            )}
            {targets.length === 0 && samples.length === 0 && (
              <span className="auto-samples-note">Nothing left in this cache right now.</span>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      className="setup-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Review and clean temp files and caches"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && stage !== 'cleaning') onClose()
      }}
    >
      <div className="auto-card">
        <header className="auto-head">
          <span className="auto-icon">
            <Sparkles size={21} />
          </span>
          <div className="auto-head-copy">
            <div className="eyebrow accent">Quick clean</div>
            <h2>Inspect, then clear.</h2>
            <p>Open any cache folder yourself, uncheck what you want to keep, then clean the rest.</p>
          </div>
          <button
            type="button"
            className="setup-close"
            onClick={onClose}
            disabled={stage === 'cleaning'}
            aria-label="Close quick clean"
          >
            <X size={18} />
          </button>
        </header>

        <div className="auto-body">
          {stage === 'scanning' && (
            <div className="auto-status">
              <span className="auto-spinner">
                <Loader2 size={26} />
              </span>
              <strong>Checking for junk…</strong>
              <p>Looking through temp folders and known cache locations. Nothing is deleted yet.</p>
            </div>
          )}

          {stage === 'cleaning' && (
            <div className="auto-status">
              <span className="auto-spinner">
                <Eraser size={26} />
              </span>
              <strong>Cleaning…</strong>
              <p>Removing old temp and cache files. Files that are in use are left alone.</p>
            </div>
          )}

          {stage === 'ready' && scan && (
            <>
              {scan.files === 0 ? (
                <div className="auto-empty">
                  <span className="auto-empty-icon">
                    <Check size={24} />
                  </span>
                  <div>
                    <strong>Already spotless.</strong>
                    <p>
                      No temp or cache files older than an hour were found in{' '}
                      {formatNumber(scan.targets ?? 0)} checked locations.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="auto-total">
                    <span className="auto-total-icon">
                      <HardDrive size={20} />
                    </span>
                    <div>
                      <strong>{formatBytes(selectedBytes)}</strong>
                      <span>
                        {formatNumber(selectedFiles)} file{selectedFiles === 1 ? '' : 's'} selected
                        · {formatNumber(selected.length)} of {formatNumber(groups.length)} groups
                      </span>
                    </div>
                  </div>

                  <div className="auto-groups">
                    {groups.map((group) => renderGroup(group))}
                  </div>

                  {scan.truncated && (
                    <p className="auto-note">
                      There was more junk than one pass handles. Clean this batch, then check again.
                    </p>
                  )}

                  {inspectError && <p className="auto-note auto-note-error">{inspectError}</p>}
                </>
              )}

              <p className="auto-safety">
                <ShieldCheck size={14} />
                <span>
                  Only temp folders and known cache locations are touched. Documents, Downloads,
                  pictures, app data, passwords, cookies, and system files are never included.
                  Unchecked groups are left alone. Deletion is permanent and does not use the
                  Recycle Bin.
                </span>
              </p>
            </>
          )}

          {stage === 'done' && run && (
            <div className="auto-done">
              <span className="auto-done-icon">
                <Check size={26} />
              </span>
              <div>
                <strong>{formatBytes(run.bytes ?? 0)} freed.</strong>
                <p>
                  {formatNumber(run.deleted ?? 0)} file
                  {run.deleted === 1 ? '' : 's'} removed
                  {run.skipped
                    ? ` · ${formatNumber(run.skipped)} skipped because they were in use or changed`
                    : ' · nothing was left behind'}
                  .
                </p>
              </div>
            </div>
          )}

          {stage === 'error' && (
            <div className="auto-status auto-status-error">
              <span className="auto-spinner">
                <Eraser size={26} />
              </span>
              <strong>Could not finish.</strong>
              <p>{error || 'Please try again.'}</p>
            </div>
          )}
        </div>

        <footer className="auto-foot">
          {stage === 'scanning' && (
            <button type="button" className="button button-quiet" onClick={onClose}>
              Cancel
            </button>
          )}

          {stage === 'ready' && (
            <>
              <button type="button" className="button button-quiet" onClick={onClose}>
                Not now
              </button>
              {(scan?.files ?? 0) > 0 && (
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => void handleClean()}
                  disabled={selected.length === 0}
                >
                  <Eraser size={17} />
                  Clean {formatNumber(selectedFiles)} selected · {formatBytes(selectedBytes)}
                </button>
              )}
            </>
          )}

          {stage === 'done' && (
            <button type="button" className="button button-primary" onClick={onClose}>
              Done
            </button>
          )}

          {stage === 'error' && (
            <>
              <button type="button" className="button button-quiet" onClick={onClose}>
                Close
              </button>
              <button
                type="button"
                className="button button-ghost"
                onClick={() => {
                  startedRef.current = true
                  void beginScan()
                }}
              >
                <RotateCcw size={16} />
                Try again
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  )
}
