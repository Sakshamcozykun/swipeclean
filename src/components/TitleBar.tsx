import { Flame } from 'lucide-react'
import type { ReactNode } from 'react'

interface TitleBarProps {
  dayStreak: number
  children?: ReactNode
}

export function TitleBar({ dayStreak, children }: TitleBarProps) {
  return (
    <header className="titlebar">
      <div className="titlebar-left">
        <div className="brand-mark" aria-hidden="true">
          <span className="brand-card brand-card-back" />
          <span className="brand-card brand-card-front" />
        </div>
        <span className="brand-name">SwipeClean</span>
        <span className="brand-beta">Beta</span>
      </div>
      <div className="titlebar-right">
        <span className="titlebar-streak" title="Daily streak">
          <Flame size={14} strokeWidth={1.75} />
          {dayStreak > 0 ? `${dayStreak}-day streak` : 'No streak yet'}
        </span>
        {children}
      </div>
    </header>
  )
}
