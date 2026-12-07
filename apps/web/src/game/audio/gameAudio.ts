const audioMuteKey = 'brain-forge:audio-muted:v1'
const minShipmentGapMs = 250

export type GameSfxKind = 'shipment' | 'contract' | 'replenish' | 'upgrade' | 'stage' | 'clear' | 'alert'

type WebkitAudioWindow = Window & {
  webkitAudioContext?: typeof AudioContext
}

let cachedContext: AudioContext | null = null
let lastShipmentAt = 0

export function readAudioMuted(): boolean {
  try {
    return window.localStorage.getItem(audioMuteKey) === 'true'
  } catch {
    return false
  }
}

export function writeAudioMuted(muted: boolean): boolean {
  try {
    window.localStorage.setItem(audioMuteKey, muted ? 'true' : 'false')
    return true
  } catch {
    return false
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (cachedContext) return cachedContext
  const Ctor = window.AudioContext ?? (window as WebkitAudioWindow).webkitAudioContext
  if (typeof Ctor !== 'function') return null
  try {
    cachedContext = new Ctor()
    return cachedContext
  } catch {
    return null
  }
}

function scheduleTone(
  ctx: AudioContext,
  frequency: number,
  startOffset: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = 'triangle',
) {
  const now = ctx.currentTime + startOffset
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(frequency, now)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + duration + 0.02)
}

export function playGameSfx(kind: GameSfxKind, muted: boolean): void {
  if (muted) return
  if (typeof document !== 'undefined' && document.hidden) return
  if (kind === 'shipment') {
    const now = Date.now()
    if (now - lastShipmentAt < minShipmentGapMs) return
    lastShipmentAt = now
  }
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }
    if (kind === 'shipment') {
      scheduleTone(ctx, 587.33, 0, 0.09, 0.045, 'triangle')
      scheduleTone(ctx, 880, 0.05, 0.12, 0.04, 'sine')
    } else if (kind === 'replenish') {
      scheduleTone(ctx, 440, 0, 0.08, 0.05, 'triangle')
      scheduleTone(ctx, 554.37, 0.07, 0.1, 0.05, 'triangle')
      scheduleTone(ctx, 659.25, 0.14, 0.14, 0.05, 'sine')
    } else if (kind === 'contract' || kind === 'upgrade') {
      scheduleTone(ctx, 523.25, 0, 0.1, 0.055, 'triangle')
      scheduleTone(ctx, 659.25, 0.08, 0.1, 0.055, 'triangle')
      scheduleTone(ctx, 783.99, 0.16, 0.16, 0.06, 'sine')
    } else if (kind === 'stage') {
      scheduleTone(ctx, 493.88, 0, 0.09, 0.05, 'triangle')
      scheduleTone(ctx, 659.25, 0.07, 0.1, 0.055, 'triangle')
      scheduleTone(ctx, 987.77, 0.15, 0.18, 0.055, 'sine')
    } else if (kind === 'clear') {
      scheduleTone(ctx, 523.25, 0, 0.11, 0.06, 'triangle')
      scheduleTone(ctx, 659.25, 0.09, 0.11, 0.06, 'triangle')
      scheduleTone(ctx, 783.99, 0.18, 0.12, 0.065, 'triangle')
      scheduleTone(ctx, 1046.5, 0.28, 0.3, 0.07, 'sine')
    } else if (kind === 'alert') {
      scheduleTone(ctx, 311.13, 0, 0.12, 0.05, 'sawtooth')
      scheduleTone(ctx, 277.18, 0.11, 0.16, 0.045, 'sawtooth')
    }
  } catch {
    // Gracefully stay silent if audio scheduling is blocked.
  }
}

export function resetAudioStateForTests() {
  cachedContext = null
  lastShipmentAt = 0
}
