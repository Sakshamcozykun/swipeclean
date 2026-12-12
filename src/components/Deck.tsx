import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Check,
  Code2,
  File,
  FileText,
  Film,
  Flame,
  FolderOpen,
  FolderTree,
  HardDrive,
  Image as ImageIcon,
  Lock,
  Music,
  Package,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type {
  DecisionAction,
  DecisionResult,
  DiscardDestination,
  FileCategory,
  ScannedFile,
  SessionStats,
} from '../types'
import {
  ageLabel,
  categoryLabel,
  comboMultiplier,
  formatBytes,
  formatNumber,
} from '../lib/format'

type DragDirection = 'left' | 'right' | null

interface DragState {
  x: number
  y: number
  dragging: boolean
  exiting: DragDirection
}

const RESTING_DRAG: DragState = { x: 0, y: 0, dragging: false, exiting: null }

interface DeckProps {
  files: ScannedFile[]
  index: number
  combo: number
  session: SessionStats
  destination: DiscardDestination
  blocked: boolean
  onDecide: (action: DecisionAction, file: ScannedFile) => Promise<DecisionResult>
  onReveal: (file: ScannedFile) => void
  onEnd: () => void
}

const CATEGORY_ICONS: Record<FileCategory, typeof File> = {
  image: ImageIcon,
  video: Film,
  audio: Music,
  document: FileText,
  archive: Archive,
  installer: Package,
  code: Code2,
  folder: FolderTree,
  other: File,
}

const THUMBNAIL_CACHE = new Map<string, string | null>()
const THUMBNAIL_PENDING = new Map<string, Promise<string | null>>()

function shouldLoadThumbnail(category: FileCategory): boolean {
  return category === 'image' || category === 'video' || category === 'document'
}

function cardWhisper(file: ScannedFile): string {
  if (file.isFolder) {
    return 'Looks like an app, game, or project pack. Treat the whole thing as one call.'
  }
  if (file.duplicateCount > 1) {
    return `You've got ${file.duplicateCount} copies. Keep the one that matters.`
  }
  if (file.category === 'installer') {
    return 'Installers are easy to grab again if you ever need them.'
  }
  if (file.ageDays >= 365) {
    return 'Untouched for over a year. No hard feelings either way.'
  }
  if (file.size >= 250 * 1024 * 1024) {
    return "That's a serious chunk of space. Big win if it can go."
  }
  if (file.category === 'image') {
    return 'A quick look could save you a duplicate download later.'
  }
  if (file.category === 'archive') {
    return 'Archives hide their contents. Peek in Explorer if you are unsure.'
  }
  return 'Only you know if this one still earns its place.'
}

function useThumbnail(file: ScannedFile): {
  thumbnail: string | null
  loading: boolean
} {
  const wanted = shouldLoadThumbnail(file.category)
  const cacheKey = `${file.id}:${file.modifiedAt}`
  const cached = THUMBNAIL_CACHE.get(cacheKey)
  const [thumbnail, setThumbnail] = useState<string | null>(cached ?? null)
  const [loading, setLoading] = useState(wanted && cached === undefined)

  useEffect(() => {
    if (!wanted) {
      setLoading(false)
      setThumbnail(null)
      return
    }

    if (THUMBNAIL_CACHE.has(cacheKey)) {
      setThumbnail(THUMBNAIL_CACHE.get(cacheKey) ?? null)
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)

    let pending = THUMBNAIL_PENDING.get(cacheKey)
    if (!pending) {
      pending = window.swipeclean
        .getThumbnail(file.id)
        .then((result) => {
          THUMBNAIL_CACHE.set(cacheKey, result)
          return result
        })
        .catch(() => {
          THUMBNAIL_CACHE.set(cacheKey, null)
          return null
        })
        .finally(() => {
          THUMBNAIL_PENDING.delete(cacheKey)
        })
      THUMBNAIL_PENDING.set(cacheKey, pending)
    }

    void pending.then((result) => {
      if (cancelled) return
      setThumbnail(result)
      setLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [cacheKey, file.id, wanted])

  return { thumbnail, loading }
}

interface SwipeCardProps {
  file: ScannedFile
  depth: number
  drag: DragState
  busy: boolean
  blocked: boolean
  zipMode: boolean
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void
  onReveal: (file: ScannedFile) => void
}

function SwipeCard({
  file,
  depth,
  drag,
  busy,
  blocked,
  zipMode,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onReveal,
}: SwipeCardProps) {
  const isTop = depth === 0
  const Icon = CATEGORY_ICONS[file.category]
  const { thumbnail, loading } = useThumbnail(file)
  const [imageLoaded, setImageLoaded] = useState(false)
  const rotate = drag.x / 22
  const exitX =
    drag.exiting === 'left'
      ? -(typeof window === 'undefined' ? 1200 : window.innerWidth + 160)
      : drag.exiting === 'right'
        ? (typeof window === 'undefined' ? 1200 : window.innerWidth + 160)
        : drag.x
  const transform = isTop
    ? drag.dragging
      ? `translate3d(${drag.x}px, ${drag.y}px, 0) rotate(${rotate}deg) scale(1.015)`
      : drag.exiting
        ? `translate3d(${exitX}px, ${drag.y}px, 0) rotate(${drag.exiting === 'left' ? -26 : 26}deg) scale(.98)`
        : 'translate3d(0, 0, 0) rotate(0deg) scale(1)'
    : undefined

  const showLeftStamp = isTop && drag.x < -6
  const showRightStamp = isTop && drag.x > 6
  const leftOpacity = isTop ? Math.min(1, Math.abs(Math.min(0, drag.x)) / 100) : 0
  const rightOpacity = isTop ? Math.min(1, Math.max(0, drag.x) / 100) : 0

  return (
    <article
      className={`swipe-card cat-${file.category}${isTop ? ' is-top' : ''} depth-${depth}${drag.dragging ? ' is-dragging' : ''}${drag.exiting ? ' is-exiting' : ''}`}
      style={
        {
          zIndex: 20 - depth,
          transform,
          '--card-tilt': `${depth === 1 ? -1.7 : depth === 2 ? 1.3 : 0}deg`,
        } as CSSProperties
      }
      aria-hidden={!isTop}
      onPointerDown={isTop ? onPointerDown : undefined}
      onPointerMove={isTop ? onPointerMove : undefined}
      onPointerUp={isTop ? onPointerUp : undefined}
      onPointerCancel={isTop ? onPointerCancel : undefined}
    >
      <div className="card-media">
        <div className={`card-art cat-${file.category}`}>
          {thumbnail ? (
            <img
              className={`card-thumb${imageLoaded ? ' is-loaded' : ''}`}
              src={thumbnail}
              alt={file.name}
              draggable={false}
              onLoad={() => setImageLoaded(true)}
            />
          ) : (
            <div className="card-art-fallback">
              <span className="art-ext">{file.isFolder ? 'PACK' : file.extension || 'FILE'}</span>
              <span className="art-glyph">
                <Icon size={file.isFolder ? 66 : 74} strokeWidth={1.15} />
              </span>
              <span className="art-orbit art-orbit-one" />
              <span className="art-orbit art-orbit-two" />
            </div>
          )}
          {loading && <span className="thumb-loading" />}
          <span className="media-vignette" />
        </div>

        <div className="card-topline">
          <span className={`category-chip cat-${file.category}`}>
            <Icon size={13} />
            {categoryLabel(file.category)}
          </span>
          <span className="card-size">{formatBytes(file.size)}</span>
        </div>

        {file.duplicateCount > 1 && !file.isFolder && (
          <span className="duplicate-chip">×{file.duplicateCount} copies</span>
        )}

        {isTop && (
          <>
            <div
              className="swipe-stamp swipe-stamp-trash"
              style={{ opacity: leftOpacity, transform: `rotate(-10deg) scale(${0.92 + leftOpacity * 0.08})` }}
              aria-hidden={!showLeftStamp}
            >
              {zipMode ? <Archive size={20} /> : <Trash2 size={20} />}
              {zipMode
                ? file.isFolder
                  ? 'ARCHIVE PACK'
                  : 'ARCHIVE'
                : file.isFolder
                  ? 'TRASH PACK'
                  : 'TRASH'}
            </div>
            <div
              className="swipe-stamp swipe-stamp-keep"
              style={{ opacity: rightOpacity, transform: `rotate(10deg) scale(${0.92 + rightOpacity * 0.08})` }}
              aria-hidden={!showRightStamp}
            >
              <Check size={20} />
              {file.isFolder ? 'KEEP PACK' : 'KEEP'}
            </div>
          </>
        )}
      </div>

      <div className="card-body">
        <div className="card-title-row">
          <h2 title={file.name}>{file.name}</h2>
          {isTop && (
            <button
              type="button"
              className="reveal-button"
              onClick={(event) => {
                event.stopPropagation()
                onReveal(file)
              }}
              onPointerDown={(event) => event.stopPropagation()}
              aria-label={`Show ${file.name} in Explorer`}
              title="Show in Explorer"
              disabled={blocked || busy}
            >
              <FolderOpen size={17} />
            </button>
          )}
        </div>

        <p className="card-path" title={file.relativePath}>
          <span>{file.rootName}</span>
          <span className="path-divider">/</span>
          {file.relativePath}
        </p>

        {file.isFolder && (
          <p className="bundle-note">
            <Lock size={12} />
            <span>
              All {file.partial ? `${formatNumber(file.fileCount ?? 0)}+` : formatNumber(file.fileCount ?? 0)}{' '}
              files in this folder stay or go together. Individual files are locked.
            </span>
          </p>
        )}

        <div className="card-tags">
          {file.reasons.map((reason) => (
            <span key={reason}>{reason}</span>
          ))}
        </div>

        <p className="card-whisper">
          <Sparkles size={12} />
          {cardWhisper(file)}
        </p>

        <div className="card-meta">
          <span>{ageLabel(file.ageDays)}</span>
          <span className="meta-dot" />
          <span>{formatBytes(file.size)}</span>
          <span className="meta-dot" />
          <span>
            {file.isFolder
              ? `${formatNumber(file.fileCount ?? 0)}${file.partial ? '+' : ''} files`
              : file.extension
                ? file.extension.toUpperCase()
                : 'FILE'}
          </span>
        </div>
      </div>
    </article>
  )
}

export function Deck({
  files,
  index,
  combo,
  session,
  destination,
  blocked,
  onDecide,
  onReveal,
  onEnd,
}: DeckProps) {
  const zipMode = destination === 'zip'
  const active = files[index]
  const visible = files.slice(index, index + 3)
  const total = files.length
  const [drag, setDrag] = useState<DragState>(RESTING_DRAG)
  const [busy, setBusy] = useState(false)
  const pointerRef = useRef<{ id: number; startX: number; startY: number } | null>(null)
  const activeIdRef = useRef<string | undefined>(active?.id)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (activeIdRef.current === active?.id) return
    activeIdRef.current = active?.id
    pointerRef.current = null
    setDrag(RESTING_DRAG)
    setBusy(false)
  }, [active?.id])

  const trigger = useCallback(
    async (direction: 'left' | 'right') => {
      if (!active || busy || blocked) return

      setBusy(true)
      setDrag({
        x: direction === 'left' ? -60 : 60,
        y: 0,
        dragging: false,
        exiting: direction,
      })

      await new Promise((resolve) => setTimeout(resolve, 235))

      let result: DecisionResult = { ok: false }
      try {
        result = await onDecide(direction === 'left' ? 'trash' : 'keep', active)
      } catch {
        result = { ok: false, error: 'Something went wrong.' }
      }

      if (!mountedRef.current) return

      if (!result.ok) {
        setDrag(RESTING_DRAG)
        setBusy(false)
      } else {
        setDrag(RESTING_DRAG)
        setBusy(false)
      }
    },
    [active, blocked, busy, onDecide],
  )

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!active || busy || blocked || event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      pointerRef.current = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
      }
      setDrag({ x: 0, y: 0, dragging: true, exiting: null })
    },
    [active, blocked, busy],
  )

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const pointer = pointerRef.current
      if (!pointer || pointer.id !== event.pointerId || !active) return
      setDrag({
        x: event.clientX - pointer.startX,
        y: (event.clientY - pointer.startY) * 0.42,
        dragging: true,
        exiting: null,
      })
    },
    [active],
  )

  const handlePointerEnd = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const pointer = pointerRef.current
      if (!pointer || pointer.id !== event.pointerId) return
      pointerRef.current = null
      try {
        event.currentTarget.releasePointerCapture(event.pointerId)
      } catch {
        // The pointer may already be released.
      }

      const distance = event.clientX - pointer.startX
      if (distance > 105) {
        void trigger('right')
      } else if (distance < -105) {
        void trigger('left')
      } else {
        setDrag(RESTING_DRAG)
      }
    },
    [trigger],
  )

  const handlePointerCancel = useCallback(() => {
    pointerRef.current = null
    setDrag(RESTING_DRAG)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (blocked || event.repeat) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        void trigger('left')
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        void trigger('right')
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [blocked, trigger])

  const progress = total > 0 ? (index / total) * 100 : 0
  const showCombo = combo > 0

  return (
    <section className="run-view">
      <header className="run-top">
        <div className="run-title">
          <div className="eyebrow">
            <span className="live-dot" />
            Sweep in progress
          </div>
          <h1>Make the call.</h1>
          <p>{zipMode ? 'Left to archive. Right to keep.' : 'Left to recycle. Right to keep.'}</p>
        </div>

        <div className="run-metrics">
          <div className={`run-metric${showCombo ? ' is-hot' : ''}`}>
            <span className="metric-icon">
              <Flame size={17} />
            </span>
            <span className="metric-copy">
              <strong key={combo} className={showCombo ? 'pop' : ''}>
                {showCombo ? `${combo}×` : '—'}
              </strong>
              <small>{showCombo ? comboMultiplier(combo) : 'combo'}</small>
            </span>
          </div>

          <div className="run-metric">
            <span className="metric-icon">
              <Trash2 size={17} />
            </span>
            <span className="metric-copy">
              <strong>{formatNumber(session.trashed)}</strong>
              <small>{zipMode ? 'archived' : 'recycled'}</small>
            </span>
          </div>

          <div className="run-metric">
            <span className="metric-icon">
              <HardDrive size={17} />
            </span>
            <span className="metric-copy">
              <strong>{formatBytes(session.bytes)}</strong>
              <small>reclaimed</small>
            </span>
          </div>
        </div>

        <button
          type="button"
          className="end-run"
          onClick={onEnd}
          disabled={busy}
        >
          <X size={15} />
          End run
        </button>
      </header>

      <div className="run-progress-row">
        <span>
          Card <strong>{Math.min(index + 1, total)}</strong> of {formatNumber(total)}
        </span>
        <div className="run-progress" aria-hidden="true">
          <span style={{ width: `${progress}%` }} />
        </div>
        <span>{formatNumber(session.xp)} XP this run</span>
      </div>

      <div className="deck-area">
        <div className="deck-stage">
          {visible.length > 0 ? (
            visible
              .slice()
              .reverse()
              .map((file, reverseIndex) => {
                const depth = visible.length - 1 - reverseIndex
                return (
                  <SwipeCard
                    key={file.id}
                    file={file}
                    depth={depth}
                    drag={drag}
                    busy={busy}
                    blocked={blocked}
                    zipMode={zipMode}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerEnd}
                    onPointerCancel={handlePointerCancel}
                    onReveal={onReveal}
                  />
                )
              })
          ) : (
            <div className="deck-finished">
              <Sparkles size={28} />
              <strong>Deck cleared.</strong>
              <span>Tallying the damage…</span>
            </div>
          )}
        </div>
      </div>

      <div className="deck-controls">
        <div className="control-unit">
          <button
            type="button"
            className="swipe-control trash-control"
            onClick={() => void trigger('left')}
            disabled={!active || busy || blocked}
            aria-label={zipMode ? 'Move file into the sprint archive' : 'Move file to the Recycle Bin'}
          >
            <Trash2 size={25} />
          </button>
          <span className="control-label">
            <kbd>←</kbd> {zipMode ? 'Archive' : 'Trash'}
          </span>
        </div>

        <div className="control-hint">
          <ArrowLeft size={14} />
          <span>Drag the card or use arrow keys</span>
          <ArrowRight size={14} />
        </div>

        <div className="control-unit">
          <button
            type="button"
            className="swipe-control keep-control"
            onClick={() => void trigger('right')}
            disabled={!active || busy || blocked}
            aria-label="Keep this file"
          >
            <Check size={27} />
          </button>
          <span className="control-label">
            <kbd>→</kbd> Keep
          </span>
        </div>
      </div>
    </section>
  )
}
