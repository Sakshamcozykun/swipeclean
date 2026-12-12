import { Flame } from 'lucide-react'

interface TitleBarProps {
  dayStreak: number
}

export function TitleBar({ dayStreak }: TitleBarProps) {
  return (
    <header className="titlebar">
      <div className="titlebar-left">
        <div className="brand-mark" aria-hidden="true">
          <span className="brand-card brand-card-back" />
          <span className="brand-card brand-card-front" />
        </div>
        <span className="brand-name">swipeclean</span>
        <span className="brand-beta">BETA</span>
        <span className="titlebar-streak">
          <Flame size={12} strokeWidth={2.5} />
          {dayStreak > 0 ? `${dayStreak} day streak` : 'start a streak'}
        </span>
      </div>
      <div className="titlebar-ticker" aria-hidden="true">
        SWIPE <span>·</span> KEEP <span>·</span> REPEAT
      </div>
    </header>
  )
}
