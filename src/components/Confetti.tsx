import { useMemo, type CSSProperties } from 'react'

const COLORS = ['#d9ff62', '#ff6b76', '#65f3c1', '#ffd166', '#8ca7ff', '#f7f2e7']

interface ConfettiPiece {
  id: number
  left: number
  delay: number
  duration: number
  drift: number
  color: string
  size: number
  rotation: number
  round: boolean
}

export function Confetti({ burst }: { burst: number }) {
  const pieces = useMemo<ConfettiPiece[]>(() => {
    if (burst === 0) return []
    return Array.from({ length: 64 }, (_, index) => ({
      id: index,
      left: Math.random() * 100,
      delay: Math.random() * 420,
      duration: 2200 + Math.random() * 1700,
      drift: -140 + Math.random() * 280,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      size: 6 + Math.random() * 7,
      rotation: Math.random() * 540 - 270,
      round: Math.random() > 0.72,
    }))
  }, [burst])

  if (pieces.length === 0) return null

  return (
    <div className="confetti-layer" key={burst} aria-hidden="true">
      {pieces.map((piece) => (
        <span
          key={piece.id}
          className={`confetti-piece${piece.round ? ' is-round' : ''}`}
          style={
            {
              left: `${piece.left}%`,
              width: `${piece.size}px`,
              height: `${piece.round ? piece.size : piece.size * 1.8}px`,
              backgroundColor: piece.color,
              animationDelay: `${piece.delay}ms`,
              animationDuration: `${piece.duration}ms`,
              '--drift': `${piece.drift}px`,
              '--spin': `${piece.rotation}deg`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}
