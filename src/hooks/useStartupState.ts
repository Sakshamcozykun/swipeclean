import { useEffect, useState } from 'react'
import type { DriveInfo, SprintSession } from '../types'

/**
 * Loads the drives list and any unfinished sprint once, when the window
 * mounts. A scan that starts before the session lookup finishes wins: we do
 * not want to offer to resume something the user has already moved past.
 */
export function useStartupState(scanningRef: React.RefObject<boolean>) {
  const [drives, setDrives] = useState<DriveInfo[]>([])
  const [resumeOffer, setResumeOffer] = useState<SprintSession | null>(null)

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
  }, [scanningRef])

  return { drives, resumeOffer, setResumeOffer }
}
