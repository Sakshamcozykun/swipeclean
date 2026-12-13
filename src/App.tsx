import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { TitleBar } from './components/TitleBar'
import { Sidebar } from './components/Sidebar'
import { Welcome } from './components/Welcome'
import { Scanning } from './components/Scanning'
import { Deck } from './components/Deck'
import { Review } from './components/Review'
import { ResumePrompt } from './components/ResumePrompt'
import { Summary } from './components/Summary'
import { LevelUp } from './components/LevelUp'
import { Confetti } from './components/Confetti'
import { Toast } from './components/Toast'
import { SprintSetup } from './components/SprintSetup'
import { AutoClean } from './components/AutoClean'
import type {
  CleanupRunResult,
  DecisionAction,
  DecisionResult,
  DriveInfo,
  Profile,
  ScanMeta,
  ScanProgress,
  ScanRequest,
  ScanSettings,
  ScannedFile,
  SessionCommitResult,
  SessionStats,
  SprintFinishResult,
  SprintSession,
  ToastMessage,
} from './types'
import { formatBytes, levelInfo, xpForTrash } from './lib/format'
import {
  DAILY_GOAL,
  applyTrashToProfile,
  loadFolders,
  loadProfile,
  loadSettings,
  rollDailyProfile,
  saveFolders,
  saveProfile,
  saveSettings,
} from './lib/storage'
import {
  playClickSound,
  playComboSound,
  playCompleteSound,
  playErrorSound,
  playKeepSound,
  playLevelSound,
  playTrashSound,
  setSoundEnabled,
} from './lib/sound'

type AppPhase = 'welcome' | 'scanning' | 'deck' | 'review' | 'summary'

function emptySession(startedAt = Date.now()): SessionStats {
  return {
    trashed: 0,
    kept: 0,
    bytes: 0,
    xp: 0,
    reviewed: 0,
    bestCombo: 0,
    startedAt,
  }
}

/** Replay staged decisions to keep stats, combo, and pending XP consistent. */
function deriveSession(
  queue: ScannedFile[],
  decisions: DecisionAction[],
  startedAt: number,
): { session: SessionStats; combo: number } {
  let combo = 0
  let bestCombo = 0
  let trashed = 0
  let kept = 0
  let bytes = 0
  let xp = 0
  let reviewed = 0

  for (let position = 0; position < decisions.length; position += 1) {
    const decision = decisions[position]
    const file = queue[position]
    if (!decision || !file) continue
    reviewed += 1

    if (decision === 'keep') {
      kept += 1
      combo = 0
      continue
    }

    trashed += 1
    bytes += file.size
    combo += 1
    bestCombo = Math.max(bestCombo, combo)
    xp += xpForTrash(file.size, combo)
  }

  return {
    session: {
      trashed,
      kept,
      bytes,
      xp,
      reviewed,
      bestCombo,
      startedAt,
    },
    combo,
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export default function App() {
  const [folders, setFolders] = useState<string[]>(() => loadFolders())
  const [profile, setProfile] = useState<Profile>(() => loadProfile())
  const [settings, setSettings] = useState<ScanSettings>(() => loadSettings())
  const [drives, setDrives] = useState<DriveInfo[]>([])
  const [setupOpen, setSetupOpen] = useState(false)
  const [autoCleanOpen, setAutoCleanOpen] = useState(false)
  const [phase, setPhase] = useState<AppPhase>('welcome')
  const [queue, setQueue] = useState<ScannedFile[]>([])
  const [index, setIndex] = useState(0)
  const [decisions, setDecisions] = useState<DecisionAction[]>([])
  const [sessionStartedAt, setSessionStartedAt] = useState(() => Date.now())
  const [scanMeta, setScanMeta] = useState<ScanMeta | null>(null)
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const [levelUp, setLevelUp] = useState<number | null>(null)
  const [confettiBurst, setConfettiBurst] = useState(0)
  const [archive, setArchive] = useState<SprintFinishResult | null>(null)
  const [commitResult, setCommitResult] = useState<SessionCommitResult | null>(null)
  const [finalSession, setFinalSession] = useState<SessionStats | null>(null)
  const [committing, setCommitting] = useState(false)
  const [commitError, setCommitError] = useState<string | null>(null)
  const [resumeOffer, setResumeOffer] = useState<SprintSession | null>(null)
  const [resumeBusy, setResumeBusy] = useState(false)

  const profileRef = useRef(profile)
  const scanningRef = useRef(false)
  const toastTimerRef = useRef<number | null>(null)
  const celebrationRef = useRef(false)
  const committingRef = useRef(false)

  const { session: pendingSession, combo } = useMemo(
    () => deriveSession(queue, decisions, sessionStartedAt),
    [decisions, queue, sessionStartedAt],
  )
  const session = finalSession ?? pendingSession
  const reviewedCount = pendingSession.reviewed
  const unreviewed = Math.max(0, queue.length - index)
  const zipMode = (scanMeta?.destination ?? settings.destination) === 'zip'

  useEffect(() => {
    saveFolders(folders)
  }, [folders])

  useEffect(() => {
    profileRef.current = profile
    saveProfile(profile)
  }, [profile])

  useEffect(() => {
    saveSettings(settings)
  }, [settings])

  useEffect(() => {
    setSoundEnabled(profile.soundOn)
  }, [profile.soundOn])

  useEffect(() => {
    if (!window.swipeclean) return
    return window.swipeclean.onScanProgress((nextProgress) => {
      setScanProgress(nextProgress)
    })
  }, [])

  useEffect(() => {
    if (!window.swipeclean) return
    let cancelled = false
    void window.swipeclean.listDrives().then((list) => {
      if (!cancelled) setDrives(list)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!window.swipeclean) return
    let cancelled = false
    void window.swipeclean.loadSession().then((result) => {
      if (cancelled || scanningRef.current) return
      if (result.exists && result.session && result.session.queue.length > 0) {
        setResumeOffer(result.session)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setProfile((current) => rollDailyProfile(current))
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (phase !== 'deck' || queue.length === 0 || index < queue.length) return
    const timer = window.setTimeout(() => setPhase('review'), 260)
    return () => window.clearTimeout(timer)
  }, [index, phase, queue.length])

  useEffect(() => {
    if (phase === 'summary' && !celebrationRef.current) {
      celebrationRef.current = true
      if (session.trashed > 0) {
        setConfettiBurst((value) => value + 1)
        playCompleteSound()
      }
    } else if (phase !== 'summary') {
      celebrationRef.current = false
    }
  }, [phase, session.trashed])

  // Persist the unfinished sprint after every decision so a relaunch can resume it.
  useEffect(() => {
    if (!window.swipeclean || !scanMeta || queue.length === 0) return
    if (phase !== 'deck' && phase !== 'review') return
    if (committingRef.current) return

    void window.swipeclean
      .saveSession({
        version: 1,
        queue,
        index,
        decisions,
        meta: scanMeta,
        settings,
        startedAt: sessionStartedAt,
        savedAt: Date.now(),
      })
      .catch(() => {})
  }, [decisions, index, phase, queue, scanMeta, sessionStartedAt, settings])

  const showToast = useCallback(
    (
      message: Omit<ToastMessage, 'id'>,
      duration = 2800,
    ) => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
      setToast({ ...message, id: Date.now() + Math.random() })
      toastTimerRef.current = window.setTimeout(() => setToast(null), duration)
    },
    [],
  )

  const handlePickFolders = useCallback(async () => {
    if (!window.swipeclean) return
    playClickSound()

    try {
      const result = await window.swipeclean.pickFolders()
      if (result.rejected.length > 0) {
        showToast(
          {
            tone: 'error',
            title: 'A folder was skipped',
            detail: result.rejected[0].reason,
          },
          4600,
        )
      }
      if (result.paths.length === 0) return

      const existing = new Set(folders.map((folder) => folder.toLowerCase()))
      const next = [...folders]
      let addedCount = 0

      for (const folder of result.paths) {
        const key = folder.toLowerCase()
        if (existing.has(key) || next.length >= 12) continue
        next.push(folder)
        existing.add(key)
        addedCount += 1
      }

      setFolders(next)

      if (addedCount > 0) {
        showToast({
          tone: 'info',
          title: addedCount === 1 ? 'Folder added' : `${addedCount} folders added`,
          detail: 'Ready when you are.',
        })
      }
    } catch {
      showToast(
        {
          tone: 'error',
          title: 'Folder picker failed',
          detail: 'Please try again.',
        },
        4200,
      )
    }
  }, [folders, showToast])

  const handleRemoveFolder = useCallback(
    (folder: string) => {
      if (phase === 'scanning' || phase === 'deck' || phase === 'review') return
      setFolders((current) => current.filter((item) => item !== folder))
      playClickSound()
    },
    [phase],
  )

  const startScan = useCallback(
    async (nextSettings: ScanSettings) => {
      if (scanningRef.current) return
      if (!window.swipeclean) {
        showToast(
          {
            tone: 'error',
            title: 'Desktop shell unavailable',
            detail: 'Run SwipeClean through Electron.',
          },
          4800,
        )
        return
      }

      if (nextSettings.scope === 'folders' && folders.length === 0) {
        void handlePickFolders()
        return
      }

      if (nextSettings.scope === 'drive' && !nextSettings.drive) {
        showToast(
          {
            tone: 'error',
            title: 'Choose a drive',
            detail: 'Entire-drive sweeps need to know which drive to walk.',
          },
          4200,
        )
        return
      }

      let archivePath = nextSettings.archivePath
      if (nextSettings.destination === 'zip' && !archivePath) {
        archivePath = await window.swipeclean.pickArchivePath()
        if (!archivePath) {
          showToast({
            tone: 'info',
            title: 'Sprint not started',
            detail: 'Pick an archive location or switch to the Recycle Bin.',
          })
          return
        }
      }

      const effectiveSettings: ScanSettings = {
        ...nextSettings,
        archivePath: nextSettings.destination === 'zip' ? archivePath : null,
      }
      setSettings(effectiveSettings)
      setSetupOpen(false)

      const request: ScanRequest = {
        folders,
        scope: effectiveSettings.scope,
        drive: effectiveSettings.scope === 'drive' ? effectiveSettings.drive : null,
        filters: {
          categories: effectiveSettings.categories,
          minBytes: effectiveSettings.minBytes,
          olderThanDays: effectiveSettings.olderThanDays,
        },
        destination: effectiveSettings.destination,
        archivePath: effectiveSettings.archivePath,
        sortBy: effectiveSettings.sortBy,
      }

      scanningRef.current = true
      celebrationRef.current = false
      committingRef.current = false
      setArchive(null)
      setCommitResult(null)
      setFinalSession(null)
      setCommitError(null)
      setCommitting(false)
      setCancelling(false)
      setPhase('scanning')
      setQueue([])
      setIndex(0)
      setDecisions([])
      setSessionStartedAt(Date.now())
      setScanMeta(null)
      setResumeOffer(null)
      setScanProgress({
        phase: 'walking',
        scanned: 0,
        foldersScanned: 0,
        skipped: 0,
      })
      playClickSound()

      try {
        const result = await window.swipeclean.startScan(request)

        if (!result.ok) {
          setPhase('welcome')
          if (result.cancelled) {
            showToast({
              tone: 'info',
              title: 'Sweep cancelled',
              detail: 'Your files were not touched.',
            })
          } else {
            showToast(
              {
                tone: 'error',
                title: 'Scan failed',
                detail: result.error || 'Try a smaller folder.',
              },
              5000,
            )
          }
          return
        }

        setScanMeta(result.meta)
        setQueue(result.files)

        if (result.rejected && result.rejected.length > 0) {
          showToast(
            {
              tone: 'error',
              title: 'Some folders were skipped',
              detail: result.rejected[0].reason,
            },
            4600,
          )
        }

        await delay(result.files.length === 0 ? 500 : 280)

        if (result.files.length === 0) {
          setPhase('summary')
        } else {
          setPhase('deck')
        }
      } catch {
        setPhase('welcome')
        showToast(
          {
            tone: 'error',
            title: 'Something went wrong',
            detail: 'The sweep could not finish. Please try again.',
          },
          4800,
        )
      } finally {
        scanningRef.current = false
        setCancelling(false)
      }
    },
    [folders, handlePickFolders, showToast],
  )

  const handleCancelScan = useCallback(async () => {
    if (cancelling || !window.swipeclean) return
    setCancelling(true)
    playClickSound()
    try {
      await window.swipeclean.cancelScan()
    } catch {
      setCancelling(false)
    }
  }, [cancelling])

  const handleDecision = useCallback(
    async (action: DecisionAction, file: ScannedFile): Promise<DecisionResult> => {
      const position = index
      if (queue[position]?.id !== file.id) return { ok: false }

      setDecisions((current) => {
        const next = current.slice()
        next[position] = action
        return next
      })
      setIndex((current) => current + 1)

      if (action === 'keep') {
        playKeepSound()
        // Keeps are safe to remember right away. Trash marks are only recorded
        // when the final confirmation actually removes the item.
        void window.swipeclean
          ?.recordReview({
            path: file.path,
            size: file.size,
            modifiedAt: file.modifiedAt,
            decision: 'keep',
            kind: file.isFolder ? 'folder' : 'file',
            fileCount: file.fileCount,
          })
          .catch(() => {})
        return { ok: true }
      }

      playTrashSound()
      const nextCombo = combo + 1
      if (nextCombo % 5 === 0) {
        setConfettiBurst((value) => value + 1)
        playComboSound()
        showToast(
          {
            tone: 'combo',
            title: `${nextCombo}× combo`,
            detail: 'Marked for delete — nothing removed yet.',
          },
          2600,
        )
      } else {
        showToast(
          {
            tone: 'info',
            title: 'Marked for delete',
            detail: `${formatBytes(file.size)} · nothing is removed until you confirm`,
          },
          1900,
        )
      }

      return { ok: true }
    },
    [combo, index, queue, showToast],
  )

  const handleReveal = useCallback(
    async (file: ScannedFile) => {
      if (!window.swipeclean) return
      playClickSound()
      const result = await window.swipeclean.revealFile(file.path)
      if (!result.ok) {
        showToast({
          tone: 'error',
          title: 'Could not open Explorer',
          detail: 'The item may have moved.',
        })
      }
    },
    [showToast],
  )

  const handleEndRun = useCallback(() => {
    playClickSound()
    if (reviewedCount > 0) {
      setPhase('review')
    } else {
      setPhase('welcome')
    }
  }, [reviewedCount])

  const handleToggleDecision = useCallback(
    (position: number) => {
      playClickSound()
      setDecisions((current) => {
        const next = current.slice()
        const existing = next[position]
        next[position] = existing === 'trash' ? 'keep' : 'trash'
        return next
      })
    },
    [],
  )

  const handleBackToDeck = useCallback(() => {
    if (index >= queue.length) return
    playClickSound()
    setPhase('deck')
  }, [index, queue.length])

  const handleAbandon = useCallback(async () => {
    if (committingRef.current) return
    playClickSound()
    try {
      await window.swipeclean?.clearSession()
    } catch {
      // Nothing was staged in the main process.
    }
    setDecisions([])
    setQueue([])
    setIndex(0)
    setScanMeta(null)
    setFinalSession(null)
    setCommitResult(null)
    setArchive(null)
    setPhase('welcome')
    showToast({
      tone: 'info',
      title: 'Sprint closed',
      detail: 'Nothing was deleted. Your files are exactly where they were.',
    })
  }, [showToast])

  const handleConfirmCommit = useCallback(async () => {
    if (committingRef.current || !window.swipeclean || !scanMeta) return
    committingRef.current = true
    setCommitting(true)
    setCommitError(null)
    playClickSound()

    try {
      await window.swipeclean.saveSession({
        version: 1,
        queue,
        index,
        decisions,
        meta: scanMeta,
        settings,
        startedAt: sessionStartedAt,
        savedAt: Date.now(),
      })

      const result = await window.swipeclean.commitSession()
      if (!result.ok) {
        committingRef.current = false
        setCommitting(false)
        setCommitError(result.error || 'The sprint could not be finished.')
        playErrorSound()
        return
      }

      const succeeded = new Set(
        (result.results || []).filter((entry) => entry.ok).map((entry) => entry.path),
      )

      let nextProfile = profileRef.current
      let comboRun = 0
      let bestCombo = 0
      let trashed = 0
      let kept = 0
      let bytes = 0
      let xp = 0
      let reviewed = 0

      for (let position = 0; position < decisions.length; position += 1) {
        const decision = decisions[position]
        const file = queue[position]
        if (!decision || !file) continue
        reviewed += 1

        if (decision === 'keep') {
          kept += 1
          comboRun = 0
          continue
        }
        if (!succeeded.has(file.path)) continue

        comboRun += 1
        bestCombo = Math.max(bestCombo, comboRun)
        const gain = xpForTrash(file.size, comboRun)
        xp += gain
        trashed += 1
        bytes += file.size
        nextProfile = applyTrashToProfile(nextProfile, file.size, gain)
      }

      nextProfile = {
        ...nextProfile,
        bestCombo: Math.max(nextProfile.bestCombo, bestCombo),
      }

      const previousLevel = levelInfo(profileRef.current.xp).level
      const nextLevel = levelInfo(nextProfile.xp).level
      profileRef.current = nextProfile
      setProfile(nextProfile)

      setFinalSession({
        trashed,
        kept,
        bytes,
        xp,
        reviewed,
        bestCombo,
        startedAt: sessionStartedAt,
      })
      setCommitResult(result)
      setArchive(result.archive ?? null)
      setCommitting(false)
      setPhase('summary')

      if (nextLevel > previousLevel) {
        setLevelUp(nextLevel)
        setConfettiBurst((value) => value + 1)
        playLevelSound()
      }

      const failed = result.failed ?? 0
      if (trashed > 0) {
        showToast(
          {
            tone: 'success',
            title: zipMode ? 'Sprint archived' : 'Sprint confirmed',
            detail: `${trashed} item${trashed === 1 ? '' : 's'} ${
              zipMode ? 'packed and removed' : 'sent to the Recycle Bin'
            }${failed > 0 ? ` · ${failed} could not be removed` : ''}`,
          },
          4800,
        )
      } else if (failed > 0) {
        showToast(
          {
            tone: 'error',
            title: 'Nothing was removed',
            detail: `${failed} item${failed === 1 ? '' : 's'} could not be deleted. They are still in place.`,
          },
          5600,
        )
      } else {
        showToast({
          tone: 'info',
          title: 'Sprint finished',
          detail: 'No items were marked for deletion.',
        })
      }
    } catch {
      committingRef.current = false
      setCommitting(false)
      setCommitError('The sprint could not be finished. Nothing else was removed.')
      playErrorSound()
    } finally {
      committingRef.current = false
    }
  }, [decisions, index, queue, scanMeta, sessionStartedAt, settings, showToast, zipMode])

  const handleResume = useCallback(() => {
    const saved = resumeOffer
    if (!saved) return
    playClickSound()

    setSettings(saved.settings)
    setScanMeta(saved.meta)
    setQueue(saved.queue)
    setDecisions(saved.decisions)
    setIndex(saved.index)
    setSessionStartedAt(saved.startedAt)
    setFinalSession(null)
    setCommitResult(null)
    setArchive(null)
    setCommitError(null)
    celebrationRef.current = false
    setResumeOffer(null)
    setPhase(saved.index >= saved.queue.length ? 'review' : 'deck')

    showToast(
      {
        tone: 'info',
        title: 'Sprint resumed',
        detail: `${saved.decisions.filter(Boolean).length} reviewed · ${
          saved.queue.length - saved.index
        } cards left`,
      },
      3600,
    )
  }, [resumeOffer, showToast])

  const handleDiscardResume = useCallback(async () => {
    if (!resumeOffer) return
    setResumeBusy(true)
    playClickSound()
    try {
      await window.swipeclean?.clearSession()
    } catch {
      // Nothing to clear.
    }
    setResumeOffer(null)
    setResumeBusy(false)
    showToast({
      tone: 'info',
      title: 'Starting fresh',
      detail: 'The previous sprint was closed without changing any files.',
    })
  }, [resumeOffer, showToast])

  const handleToggleSound = useCallback(() => {
    const soundOn = !profileRef.current.soundOn
    const nextProfile = { ...profileRef.current, soundOn }
    profileRef.current = nextProfile
    setProfile(nextProfile)
    setSoundEnabled(soundOn)
    if (soundOn) playClickSound()
  }, [])

  const handleChooseFolders = useCallback(() => {
    playClickSound()
    setSetupOpen(false)
    setPhase('welcome')
  }, [])

  const openSetup = useCallback(() => {
    playClickSound()
    setSetupOpen(true)
  }, [])

  const openAutoClean = useCallback(() => {
    playClickSound()
    setAutoCleanOpen(true)
  }, [])

  const handleAutoCleaned = useCallback(
    (result: CleanupRunResult) => {
      const deleted = result.deleted ?? 0
      const bytes = result.bytes ?? 0

      if (deleted > 0) {
        playCompleteSound()
        setConfettiBurst((value) => value + 1)
        showToast(
          {
            tone: 'success',
            title: `${formatBytes(bytes)} of junk cleared`,
            detail: `${deleted} temp/cache file${deleted === 1 ? '' : 's'} removed`,
          },
          4600,
        )
      } else {
        showToast(
          {
            tone: 'info',
            title: 'Nothing removed',
            detail: 'Everything was in use or had changed. Try again in a little while.',
          },
          4200,
        )
      }
    },
    [showToast],
  )

  const scanTargets =
    settings.scope === 'drive'
      ? [settings.drive ? settings.drive.replace(/[\\/]+$/, '') : 'Entire drive']
      : settings.scope === 'device'
        ? ['Full device']
        : folders

  return (
    <div className={`app phase-${phase}`}>
      <TitleBar dayStreak={profile.dayStreak} />

      <div className="app-shell">
        <Sidebar
          folders={folders}
          profile={profile}
          phase={phase}
          destination={scanMeta?.destination ?? settings.destination}
          onAddFolder={handlePickFolders}
          onRemoveFolder={handleRemoveFolder}
          onToggleSound={handleToggleSound}
        />

        <main className="workspace">
          {phase === 'welcome' && (
            <Welcome
              folders={folders}
              onPickFolders={handlePickFolders}
              onStartScan={openSetup}
              onAutoClean={openAutoClean}
            />
          )}

          {phase === 'scanning' && (
            <Scanning
              folders={scanTargets}
              progress={scanProgress}
              cancelling={cancelling}
              onCancel={handleCancelScan}
            />
          )}

          {phase === 'deck' && (
            <Deck
              files={queue}
              index={index}
              combo={combo}
              session={pendingSession}
              destination={scanMeta?.destination ?? settings.destination}
              blocked={levelUp !== null}
              onDecide={handleDecision}
              onReveal={handleReveal}
              onEnd={handleEndRun}
            />
          )}

          {phase === 'review' && (
            <Review
              queue={queue}
              decisions={decisions}
              destination={scanMeta?.destination ?? settings.destination}
              stats={pendingSession}
              busy={committing}
              error={commitError}
              canGoBack={index < queue.length}
              onToggle={handleToggleDecision}
              onReveal={handleReveal}
              onConfirm={() => void handleConfirmCommit()}
              onBack={handleBackToDeck}
              onAbandon={() => void handleAbandon()}
            />
          )}

          {phase === 'summary' && (
            <Summary
              session={session}
              profile={profile}
              meta={scanMeta}
              folders={scanTargets}
              archive={archive}
              commit={commitResult}
              onSweepAgain={openSetup}
              onChooseFolders={handleChooseFolders}
              onAutoClean={openAutoClean}
            />
          )}
        </main>
      </div>

      <SprintSetup
        open={setupOpen}
        folders={folders}
        drives={drives}
        initial={settings}
        onClose={() => setSetupOpen(false)}
        onPickFolders={handlePickFolders}
        onStart={(next) => void startScan(next)}
      />

      <AutoClean
        open={autoCleanOpen}
        onClose={() => setAutoCleanOpen(false)}
        onCleaned={handleAutoCleaned}
      />

      {resumeOffer && (
        <ResumePrompt
          session={resumeOffer}
          busy={resumeBusy}
          onResume={handleResume}
          onDiscard={() => void handleDiscardResume()}
        />
      )}

      <Toast toast={toast} />
      <Confetti burst={confettiBurst} />

      {levelUp !== null && (
        <LevelUp level={levelUp} onClose={() => setLevelUp(null)} />
      )}
    </div>
  )
}
