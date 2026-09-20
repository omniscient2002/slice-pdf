import { create } from 'zustand'
import type { AnimationKind, Emotion, MascotPrefs } from './types'

const KEYS = {
  enabled: 'mascotEnabled',
  hints: 'mascotHints',
  volume: 'mascotVolume',
  seenIntro: 'mascotSeenIntro',
  interactionCount: 'mascotInteractionCount',
  movement: 'mascotMovement',
  reactions: 'mascotReactions',
  peekaboo: 'mascotPeekaboo',
  focusMode: 'mascotFocusMode',
  favoriteZone: 'mascotFavoriteZone',
  position: 'mascotPosition',
} as const

function safeGet(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
  } catch {
    return null
  }
}

function safeSet(key: string, value: string) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value)
  } catch {
    // Storage may be unavailable (private mode); preferences simply won't persist.
  }
}

/** Where the user last dragged the companion, if they have moved it. */
function loadPosition(): { x: number; y: number } | null {
  try {
    const raw = safeGet(KEYS.position)
    if (!raw) return null
    const p = JSON.parse(raw)
    if (typeof p?.x === 'number' && typeof p?.y === 'number') return { x: p.x, y: p.y }
  } catch {
    // ignore malformed value
  }
  return null
}

function loadPrefs(): MascotPrefs {
  return {
    enabled: safeGet(KEYS.enabled) !== 'false',
    hints: safeGet(KEYS.hints) !== 'false',
    volume: Number(safeGet(KEYS.volume) ?? 0) || 0,
    seenIntro: safeGet(KEYS.seenIntro) === 'true',
    interactionCount: Number(safeGet(KEYS.interactionCount) ?? 0) || 0,
    // Calm by default: the companion only moves when the user interacts
    // (hover reactions). Autonomous wandering/peekaboo are opt-in.
    movement: safeGet(KEYS.movement) === 'true',
    reactions: safeGet(KEYS.reactions) !== 'false',
    peekaboo: safeGet(KEYS.peekaboo) === 'true',
    focusMode: safeGet(KEYS.focusMode) === 'true',
    favoriteZone: safeGet(KEYS.favoriteZone),
  }
}

interface MascotState extends MascotPrefs {
  emotion: Emotion
  animation: AnimationKind
  message: string | null
  messageId: number
  bubbleVisible: boolean
  working: boolean
  progress: number | null
  lowPriorityCount: number
  debugOpen: boolean
  /** User-set position (viewport px) or null to use the default corner. */
  position: { x: number; y: number } | null

  setEnabled: (enabled: boolean) => void
  setPosition: (position: { x: number; y: number } | null) => void
  setHints: (hints: boolean) => void
  setMovement: (on: boolean) => void
  setReactions: (on: boolean) => void
  setPeekaboo: (on: boolean) => void
  setFocusMode: (on: boolean) => void
  setFavoriteZone: (zone: string) => void
  markIntroSeen: () => void
  bumpInteraction: () => void
  setEmotion: (emotion: Emotion, animation?: AnimationKind) => void
  showMessage: (message: string, emotion: Emotion, animation?: AnimationKind) => void
  hideBubble: () => void
  setWorking: (working: boolean) => void
  setProgress: (progress: number | null) => void
  countLowPriority: () => void
  setDebugOpen: (open: boolean) => void
}

const initial = loadPrefs()

export const useMascotStore = create<MascotState>((set) => ({
  ...initial,
  emotion: 'idle',
  animation: 'breathe',
  message: null,
  messageId: 0,
  bubbleVisible: false,
  working: false,
  progress: null,
  lowPriorityCount: 0,
  debugOpen: false,
  position: loadPosition(),

  setPosition: (position) => {
    try {
      if (position) safeSet(KEYS.position, JSON.stringify(position))
      else if (typeof localStorage !== 'undefined') localStorage.removeItem(KEYS.position)
    } catch {
      // ignore storage errors
    }
    set({ position })
  },
  setEnabled: (enabled) => {
    safeSet(KEYS.enabled, String(enabled))
    set({ enabled, ...(enabled ? {} : { bubbleVisible: false, emotion: 'idle' }) })
  },
  setHints: (hints) => {
    safeSet(KEYS.hints, String(hints))
    set({ hints })
  },
  setMovement: (movement) => {
    safeSet(KEYS.movement, String(movement))
    set({ movement })
  },
  setReactions: (reactions) => {
    safeSet(KEYS.reactions, String(reactions))
    set({ reactions })
  },
  setPeekaboo: (peekaboo) => {
    safeSet(KEYS.peekaboo, String(peekaboo))
    set({ peekaboo })
  },
  setFocusMode: (focusMode) => {
    safeSet(KEYS.focusMode, String(focusMode))
    set({ focusMode })
  },
  setFavoriteZone: (favoriteZone) => {
    safeSet(KEYS.favoriteZone, favoriteZone)
    set({ favoriteZone })
  },
  markIntroSeen: () => {
    safeSet(KEYS.seenIntro, 'true')
    set({ seenIntro: true })
  },
  bumpInteraction: () => {
    const next = useMascotStore.getState().interactionCount + 1
    safeSet(KEYS.interactionCount, String(next))
    set({ interactionCount: next })
  },
  setEmotion: (emotion, animation = 'none') => set({ emotion, animation }),
  showMessage: (message, emotion, animation = 'none') =>
    set((state) => ({ message, emotion, animation, bubbleVisible: true, messageId: state.messageId + 1 })),
  hideBubble: () => set({ bubbleVisible: false }),
  setWorking: (working) => set({ working, ...(working ? {} : { progress: null }) }),
  setProgress: (progress) => set({ progress }),
  countLowPriority: () => set((state) => ({ lowPriorityCount: state.lowPriorityCount + 1 })),
  setDebugOpen: (debugOpen) => set({ debugOpen }),
}))
