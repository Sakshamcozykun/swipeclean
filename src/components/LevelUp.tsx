import { useEffect } from 'react'
import { Zap } from 'lucide-react'

interface LevelUpProps {
  level: number
  onClose: () => void
}

export function LevelUp({ level, onClose }: LevelUpProps) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, 3400)
    return () => window.clearTimeout(timer)
  }, [onClose])

  return (
    <div className="levelup-backdrop" role="dialog" aria-modal="true" aria-label={`Level ${level}`}>
      <div className="levelup-card">
        <div className="levelup-icon">
          <Zap size={26} />
        </div>
        <div className="eyebrow">Level up</div>
        <h2>
          Level <span>{level}</span>
        </h2>
        <p>Your cleaner leveled up.</p>
        <button type="button" className="button button-primary" onClick={onClose}>
          Continue
        </button>
      </div>
    </div>
  )
}
