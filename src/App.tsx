import { useCallback, useEffect, useRef, useState } from 'react'
import { TitleBar } from './components/TitleBar'
import { Sidebar } from './components/Sidebar'
import { Welcome } from './components/Welcome'
import { Scanning } from './components/Scanning'
import { Deck } from './components/Deck'
import { Summary } from './components/Summary'
import { LevelUp } from './components/LevelUp'
import { Confetti } from './components/Confetti'
import { Toast } from './components/Toast'
import type {
  DecisionAction,
  DecisionResult,
  Profile,
  ScanMeta,
  ScanProgress,
  ScannedFile,
  SessionStats,
  ToastMessage,
} from './types'
import { formatBytes, levelInfo, xpForTrash } from './lib/format'
import {
  DAILY_GOAL,
  applyTrashToProfile,
  loadFolders,
  loadProfile,
  rollDailyProfile,
  saveFolders,
  saveProfile,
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

type AppPhase = 'welcome' | 'scanning' | 'deck' | 'summary'

function createSession(): SessionStats {
  return {
    trashed: 0,
    kept: 0,
    bytes: 0,
    xp: 0,
    reviewed: 0,
    bestCombo: 0,
    startedAt: Date.now(),
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export default function App() {
  const [folders, setFolders] = useState<string[]>(() => loadFolders())
  const [profile, setProfile] = useState<Profile>(() => loadProfile())
  const [phase, setPhase] = useState<AppPhase>('welcome')
  const [queue, setQueue] = useState<ScannedFile[]>([])
  const [index, setIndex] = useState(0)
  const [scanMeta, setScanMeta] = useState<ScanMeta | null>(null)
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [session, setSession] = useState<SessionStats>(() => createSession())
  const [combo, setCombo] = useState(0)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const [levelUp, setLevelUp] = useState<number | null>(null)
  const [confettiBurst, setConfettiBurst] = useState(0)

  const profileRef = useRef(profile)
  const comboRef = useRef(combo)
  const scanningRef = useRef(false)
  const toastTimerRef = useRef<number | null>(null)
  const summaryCelebratedRef = useRef(false)

  useEffect(() => {
    saveFolders(folders)
  }, [folders])

  useEffect(() => {
    profileRef.current = profile
    saveProfile(profile)
  }, [profile])

  useEffect(() => {
    comboRef.current = combo
  }, [combo])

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
    const timer = window.setTimeout(() => setPhase('summary'), 220)
    return () => window.clearTimeout(timer)
  }, [index, phase, queue.length])

  useEffect(() => {
    if (phase === 'summary' && !summaryCelebratedRef.current) {
      summaryCelebratedRef.current = true
      if (session.trashed > 0) {
        setConfettiBurst((value) => value + 1)
        playCompleteSound()
      }
    } else if (phase !== 'summary') {
      summaryCelebratedRef.current = false
    }
  }, [phase, session.trashed])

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
      if (phase === 'scanning' || phase === 'deck') return
      setFolders((current) => current.filter((item) => item !== folder))
      playClickSound()
    },
    [phase],
  )

  const startScan = useCallback(
    async (targetFolders: string[]) => {
      if (scanningRef.current) return
      if (targetFolders.length === 0) {
        void handlePickFolders()
        return
      }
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

      scanningRef.current = true
      summaryCelebratedRef.current = false
      setCancelling(false)
      setPhase('scanning')
      setQueue([])
      setIndex(0)
      setScanMeta(null)
      setSession(createSession())
      setCombo(0)
      comboRef.current = 0
      setScanProgress({
        phase: 'walking',
        scanned: 0,
        foldersScanned: 0,
        skipped: 0,
      })
      playClickSound()

      try {
        const result = await window.swipeclean.startScan(targetFolders)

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
    [handlePickFolders, showToast],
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
      if (!window.swipeclean) {
        return { ok: false, error: 'Desktop shell unavailable.' }
      }

      if (action === 'keep') {
        const currentCombo = comboRef.current
        setCombo(0)
        comboRef.current = 0
        setSession((current) => ({
          ...current,
          reviewed: current.reviewed + 1,
          kept: current.kept + 1,
          bestCombo: Math.max(current.bestCombo, currentCombo),
        }))
        setIndex((current) => current + 1)
        playKeepSound()
        return { ok: true }
      }

      let result
      try {
        result = await window.swipeclean.trashFile(file.path)
      } catch {
        result = { ok: false, error: 'Windows did not respond.' }
      }

      if (!result.ok) {
        playErrorSound()
        showToast(
          {
            tone: 'error',
            title: 'Could not recycle that file',
            detail: result.error || 'It has been left untouched.',
          },
          5200,
        )
        return { ok: false }
      }

      const currentProfile = profileRef.current
      const nextCombo = comboRef.current + 1
      const xpGain = xpForTrash(file.size, nextCombo)
      const profileWithTrash = applyTrashToProfile(currentProfile, file.size, xpGain)
      const nextProfile: Profile = {
        ...profileWithTrash,
        bestCombo: Math.max(profileWithTrash.bestCombo, nextCombo),
      }

      const previousLevel = levelInfo(currentProfile.xp).level
      const nextLevel = levelInfo(nextProfile.xp).level
      const questJustCompleted =
        currentProfile.todayTrashed < DAILY_GOAL &&
        nextProfile.todayTrashed >= DAILY_GOAL

      profileRef.current = nextProfile
      setProfile(nextProfile)
      setCombo(nextCombo)
      comboRef.current = nextCombo
      setSession((current) => ({
        ...current,
        reviewed: current.reviewed + 1,
        trashed: current.trashed + 1,
        bytes: current.bytes + file.size,
        xp: current.xp + xpGain,
        bestCombo: Math.max(current.bestCombo, nextCombo),
      }))
      setIndex((current) => current + 1)
      playTrashSound()

      if (nextLevel > previousLevel) {
        setLevelUp(nextLevel)
        setConfettiBurst((value) => value + 1)
        playLevelSound()
        showToast(
          {
            tone: 'success',
            title: `Level ${nextLevel} unlocked`,
            detail: `+${xpGain} XP · ${formatBytes(file.size)} recycled`,
          },
          4200,
        )
      } else if (questJustCompleted) {
        setConfettiBurst((value) => value + 1)
        playLevelSound()
        showToast(
          {
            tone: 'combo',
            title: 'Daily quest complete',
            detail: `+${xpGain} XP · flame secured for today`,
          },
          3800,
        )
      } else if (nextCombo % 5 === 0) {
        setConfettiBurst((value) => value + 1)
        playComboSound()
        showToast(
          {
            tone: 'combo',
            title: `${nextCombo}× combo`,
            detail: `+${xpGain} XP · keep the streak alive`,
          },
          3000,
        )
      } else {
        showToast(
          {
            tone: 'success',
            title: 'Sent to Recycle Bin',
            detail: `+${xpGain} XP · ${formatBytes(file.size)}`,
          },
          2100,
        )
      }

      return { ok: true }
    },
    [showToast],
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
          detail: 'The file may have moved.',
        })
      }
    },
    [showToast],
  )

  const handleEndRun = useCallback(() => {
    playClickSound()
    if (session.reviewed > 0) {
      setPhase('summary')
    } else {
      setPhase('welcome')
    }
  }, [session.reviewed])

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
    setPhase('welcome')
  }, [])

  return (
    <div className={`app phase-${phase}`}>
      <TitleBar dayStreak={profile.dayStreak} />

      <div className="app-shell">
        <Sidebar
          folders={folders}
          profile={profile}
          phase={phase}
          onAddFolder={handlePickFolders}
          onRemoveFolder={handleRemoveFolder}
          onToggleSound={handleToggleSound}
        />

        <main className="workspace">
          {phase === 'welcome' && (
            <Welcome
              folders={folders}
              onPickFolders={handlePickFolders}
              onStartScan={() => void startScan(folders)}
            />
          )}

          {phase === 'scanning' && (
            <Scanning
              folders={folders}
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
              session={session}
              blocked={levelUp !== null}
              onDecide={handleDecision}
              onReveal={handleReveal}
              onEnd={handleEndRun}
            />
          )}

          {phase === 'summary' && (
            <Summary
              session={session}
              profile={profile}
              meta={scanMeta}
              folders={folders}
              onSweepAgain={() => void startScan(folders)}
              onChooseFolders={handleChooseFolders}
            />
          )}
        </main>
      </div>

      <Toast toast={toast} />
      <Confetti burst={confettiBurst} />

      {levelUp !== null && (
        <LevelUp level={levelUp} onClose={() => setLevelUp(null)} />
      )}
    </div>
  )
}
