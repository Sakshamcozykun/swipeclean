let audioContext: AudioContext | null = null
let soundEnabled = true

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled
}

function getContext(): AudioContext | null {
  if (!soundEnabled) return null
  try {
    if (!audioContext) {
      audioContext = new AudioContext()
    }
    if (audioContext.state === 'suspended') {
      void audioContext.resume()
    }
    return audioContext
  } catch {
    return null
  }
}

interface ToneOptions {
  type?: OscillatorType
  gain?: number
  delay?: number
  endFrequency?: number
}

function tone(frequency: number, duration: number, options: ToneOptions = {}): void {
  const context = getContext()
  if (!context) return

  try {
    const start = context.currentTime + (options.delay ?? 0)
    const oscillator = context.createOscillator()
    const gainNode = context.createGain()
    const peak = options.gain ?? 0.035

    oscillator.type = options.type ?? 'sine'
    oscillator.frequency.setValueAtTime(frequency, start)
    if (options.endFrequency) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(20, options.endFrequency),
        start + duration,
      )
    }

    gainNode.gain.setValueAtTime(0.0001, start)
    gainNode.gain.exponentialRampToValueAtTime(peak, start + 0.012)
    gainNode.gain.exponentialRampToValueAtTime(0.0001, start + duration)

    oscillator.connect(gainNode)
    gainNode.connect(context.destination)
    oscillator.start(start)
    oscillator.stop(start + duration + 0.03)
  } catch {
    // Audio is decorative only.
  }
}

export function playTrashSound(): void {
  tone(250, 0.16, { type: 'triangle', gain: 0.035, endFrequency: 105 })
  tone(130, 0.12, { type: 'sine', gain: 0.025, delay: 0.04, endFrequency: 70 })
}

export function playKeepSound(): void {
  tone(420, 0.1, { type: 'sine', gain: 0.025, endFrequency: 540 })
}

export function playComboSound(): void {
  tone(660, 0.1, { type: 'triangle', gain: 0.028 })
  tone(880, 0.13, { type: 'triangle', gain: 0.028, delay: 0.07 })
}

export function playLevelSound(): void {
  const notes = [523.25, 659.25, 783.99, 1046.5]
  notes.forEach((frequency, index) => {
    tone(frequency, 0.28, {
      type: 'sine',
      gain: 0.03,
      delay: index * 0.085,
    })
  })
}

export function playCompleteSound(): void {
  const notes = [392, 523.25, 659.25, 783.99]
  notes.forEach((frequency, index) => {
    tone(frequency, 0.36, {
      type: 'triangle',
      gain: 0.027,
      delay: index * 0.1,
    })
  })
}

export function playErrorSound(): void {
  tone(190, 0.16, { type: 'sawtooth', gain: 0.018, endFrequency: 130 })
}

export function playClickSound(): void {
  tone(560, 0.045, { type: 'sine', gain: 0.014, endFrequency: 520 })
}
