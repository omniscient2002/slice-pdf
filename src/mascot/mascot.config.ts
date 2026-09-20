import type { AnimationKind, Emotion } from './types'

export interface MascotConfig {
  /** Master switch. Also overridable by the user via preferences. */
  enabled: boolean
  name: string
  humorLevel: 'low' | 'medium' | 'high'
  animationLevel: 'subtle' | 'normal'
  /** Multiplier applied to message probabilities. 0 silences speech entirely. */
  messageFrequency: number
  onboarding: boolean
  mobile: boolean
  position: 'bottom-right'
  /** Low-priority (jokes/idle) messages allowed per browser session. */
  maxLowPriorityPerSession: number
  /** Minimum gap between any two spoken messages. */
  globalSpeechCooldownMs: number
  /** Show the developer debug panel. Dev builds only. */
  debug: boolean
  /** Long-wait nudges (ms after an action starts). */
  longWaitThresholdsMs: number[]
  /**
   * In-place character animation: idle breathing, blinking, watching the
   * cursor, and the thinking/magnifier accents. This does NOT move the
   * companion around the page.
   */
  motion: boolean
  /**
   * Position movement across the page (roam, cursor-follow, perch on hover,
   * peekaboo, scroll bob). Off by default: the companion stays where it is and
   * the user can drag it to a position it then keeps.
   */
  movement: {
    enabled: boolean
    /** Occasionally wander to another safe spot while idle. */
    roam: boolean
    /** Min/max delay between idle wanders. */
    roamIntervalMs: [number, number]
    /** Drift to the side of the screen the user is working on. */
    followCursor: boolean
    /** Minimum gap between cursor-follow moves. */
    followCooldownMs: number
    /** Fly over and react on elements when they are hovered. */
    perchOnHover: boolean
    /** Occasional peek from the screen edge. */
    peekaboo: boolean
    peekIntervalMs: [number, number]
    /** Gently bob while the page scrolls. */
    scrollBob: boolean
    /** Lean away when the cursor rushes at the ball. */
    personalSpace: boolean
    /** Remember the corner the companion last rested in. */
    favoriteCorner: boolean
    /** Hover targets the companion flies to, with the mood it adopts there. */
    perchTargets: { selector: string; emotion: Emotion; animation: AnimationKind }[]
  }
}

const isDev = (() => {
  try {
    return Boolean(import.meta.env?.DEV)
  } catch {
    return false
  }
})()

export const mascotConfig: MascotConfig = {
  enabled: true,
  name: 'Snip',
  humorLevel: 'medium',
  animationLevel: 'subtle',
  messageFrequency: 1,
  onboarding: true,
  mobile: true,
  position: 'bottom-right',
  maxLowPriorityPerSession: 8,
  globalSpeechCooldownMs: 7000,
  debug: isDev,
  longWaitThresholdsMs: [5000, 11000, 20000],
  // Alive in place (watching eyes, blink, subtle idle) but does not roam.
  motion: true,
  movement: {
    enabled: false,
    roam: true,
    roamIntervalMs: [9000, 18000],
    followCursor: true,
    followCooldownMs: 9000,
    perchOnHover: true,
    peekaboo: true,
    peekIntervalMs: [45000, 95000],
    scrollBob: true,
    personalSpace: true,
    favoriteCorner: true,
    // Kept deliberately small so hovering never feels jumpy.
    perchTargets: [
      { selector: '[data-tool-id]', emotion: 'thinking', animation: 'tilt' },
      { selector: '.upload-row .upload, .upload-container .upload', emotion: 'curious', animation: 'tilt' },
    ],
  },
}
