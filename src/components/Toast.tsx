import { AlertTriangle, CheckCircle2, Flame, Info } from 'lucide-react'
import type { ToastMessage } from '../types'

interface ToastProps {
  toast: ToastMessage | null
}

export function Toast({ toast }: ToastProps) {
  if (!toast) return null

  const Icon =
    toast.tone === 'error'
      ? AlertTriangle
      : toast.tone === 'combo'
        ? Flame
        : toast.tone === 'success'
          ? CheckCircle2
          : Info

  return (
    <div className={`toast toast-${toast.tone}`} role="status" aria-live="polite" key={toast.id}>
      <span className="toast-icon">
        <Icon size={18} />
      </span>
      <span className="toast-copy">
        <strong>{toast.title}</strong>
        {toast.detail && <small>{toast.detail}</small>}
      </span>
    </div>
  )
}
