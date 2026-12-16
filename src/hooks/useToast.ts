import { useCallback, useEffect, useRef, useState } from 'react'
import type { ToastMessage } from '../types'

/**
 * Toast state with a single self-clearing timer. Each new toast replaces the
 * previous one instead of stacking.
 */
export function useToast() {
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  const showToast = useCallback((message: Omit<ToastMessage, 'id'>, duration = 2800) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    setToast({ ...message, id: Date.now() + Math.random() })
    timerRef.current = window.setTimeout(() => setToast(null), duration)
  }, [])

  return { toast, showToast }
}
