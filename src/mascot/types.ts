export type Emotion =
  | 'idle'
  | 'happy'
  | 'excited'
  | 'curious'
  | 'thinking'
  | 'confused'
  | 'surprised'
  | 'celebrating'
  | 'sleepy'
  | 'worried'
  | 'working'
  | 'loading'
  | 'success'
  | 'error'
  | 'welcoming'
  | 'encouraging'
  | 'waving'

export type AnimationKind =
  | 'none'
  | 'breathe'
  | 'bounce'
  | 'jump'
  | 'tilt'
  | 'shake'
  | 'wave'
  | 'pulse'
  | 'nod'

export type MascotPriority = 'high' | 'medium' | 'low'

export type MascotEvent =
  | 'APP_OPEN'
  | 'FIRST_VISIT'
  | 'RETURNING_VISIT'
  | 'PAGE_ENTER'
  | 'FILE_UPLOADED'
  | 'FILE_UPLOAD_FAILED'
  | 'FILE_PROCESSED'
  | 'FILE_DOWNLOADED'
  | 'ACTION_STARTED'
  | 'ACTION_SUCCESS'
  | 'ACTION_FAILED'
  | 'EMPTY_STATE'
  | 'LONG_IDLE'
  | 'ERROR_OCCURRED'
  | 'FEATURE_USED'
  | 'MILESTONE'
  | 'SETTINGS_CHANGED'
  | 'ONBOARDING_START'
  | 'ONBOARDING_STEP'
  | 'ONBOARDING_COMPLETE'
  | 'CLICK_REACTION'

export type MascotContext = Record<string, string | number | boolean | undefined>

export interface MascotEmitOptions {
  event: MascotEvent
  context?: MascotContext
  /** Bypass cooldowns/probability (used for onboarding and explicit user actions). */
  force?: boolean
}

export interface MascotMessageEntry {
  event: MascotEvent
  emotion: Emotion
  priority: MascotPriority
  animation?: AnimationKind
  /** Static list, or a function that builds messages from the event context. */
  messages: string[] | ((context: MascotContext) => string[])
  /** Minimum time between two messages for this event. */
  cooldownMs?: number
  /** Chance (0..1) that a message is shown at all. Expressions still play. */
  probability?: number
}

export interface MascotPrefs {
  enabled: boolean
  hints: boolean
  volume: number
  seenIntro: boolean
  interactionCount: number
  /** Wander/perch around the page. */
  movement: boolean
  /** React to hovers (perch on tiles, inspect the dropzone, cheer buttons). */
  reactions: boolean
  /** Occasional peekaboo from the screen edge. */
  peekaboo: boolean
  /** Freeze the companion in place while the user works. */
  focusMode: boolean
  /** Last zone the companion rested in (remembered across sessions). */
  favoriteZone: string | null
}
