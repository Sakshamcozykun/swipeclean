import { useEffect } from 'react'
import { Sparkles, Zap } from 'lucide-react'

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
      <div className="levelup-rays" aria-hidden="true" />
      <div className="levelup-card">
        <div className="levelup-icon">
          <Zap size={30} />
        </div>
        <div className="eyebrow accent">
          <Sparkles size={14} />
          XP threshold cleared
        </div>
        <h2>
          Level <span>{level}</span>
        </h2>
        <p>Your declutter rank just went up. The pile never stood a chance.</p>
        <button type="button" className="button button-primary" onClick={onClose}>
          Keep swiping
        </button>
      </div>
    </div>
  )
}
