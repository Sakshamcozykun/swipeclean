import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  Eraser,
  HardDrive,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import type { CleanupRunResult, CleanupScanResult } from '../types'
import { formatBytes, formatNumber } from '../lib/format'

type Stage = 'scanning' | 'ready' | 'cleaning' | 'done' | 'error'

interface AutoCleanProps {
  open: boolean
  onClose: () => void
  onCleaned: (result: CleanupRunResult) => void
}

export function AutoClean({ open, onClose, onCleaned }: AutoCleanProps) {
  const [stage, setStage] = useState<Stage>('scanning')
  const [scan, setScan] = useState<CleanupScanResult | null>(null)
  const [run, setRun] = useState<CleanupRunResult | null>(null)
  const [error, setError] = useState<string | null>(null)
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

    try {
      const result = await window.swipeclean.scanCleanup()
      if (token !== tokenRef.current) return
      if (!result.ok) {
        setError(result.error || 'The junk scan hit a problem.')
        setStage('error')
        return
      }
      setScan(result)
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

  const files = scan?.files ?? 0
  const bytes = scan?.bytes ?? 0
  const groups = scan?.groups ?? []
  const busy = stage === 'scanning' || stage === 'cleaning'

  const handleClean = async () => {
    if (busy || !window.swipeclean) return
    const token = tokenRef.current
    setStage('cleaning')
    setError(null)

    try {
      const result = await window.swipeclean.runCleanup()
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

  return (
    <div
      className="setup-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Auto clean temp files and caches"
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
            <h2>Clear the junk.</h2>
            <p>Temp files, browser caches, shader caches, and crash reports — one pass.</p>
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
              {files === 0 ? (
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
                      <strong>{formatBytes(bytes)}</strong>
                      <span>
                        {formatNumber(files)} file{files === 1 ? '' : 's'} ready to remove
                      </span>
                    </div>
                  </div>

                  <div className="auto-groups">
                    {groups.map((group) => (
                      <div className="auto-group" key={group.id}>
                        <span>{group.label}</span>
                        <span>
                          {formatNumber(group.files)} files · {formatBytes(group.bytes)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {scan.truncated && (
                    <p className="auto-note">
                      There was more junk than one pass handles. Clean this batch, then check again.
                    </p>
                  )}
                </>
              )}

              <p className="auto-safety">
                <ShieldCheck size={14} />
                <span>
                  Only temp folders and known cache locations are touched. Documents, Downloads,
                  pictures, app data, passwords, cookies, and system files are never included.
                  Deletion is permanent and does not use the Recycle Bin.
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
              {files > 0 && (
                <button type="button" className="button button-primary" onClick={() => void handleClean()}>
                  <Eraser size={17} />
                  Clean {formatBytes(bytes)}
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
