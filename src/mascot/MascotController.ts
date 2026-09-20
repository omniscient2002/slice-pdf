import { mascotConfig } from './mascot.config'
import { MESSAGE_BY_EVENT, CLICK_REACTIONS, LONG_WAIT_MESSAGES } from './messages'
import { mascotEventBus } from './MascotEventBus'
import { useMascotStore } from './useMascotStore'
import type { MascotContext, MascotEmitOptions, MascotEvent, MascotMessageEntry, MascotPriority } from './types'

export interface SpeechDecisionInput {
  entry: MascotMessageEntry
  now: number
  lastGlobalSpeak: number
  lastEventSpeak: number
  lowPriorityCount: number
  hints: boolean
  busy: boolean
  force?: boolean
  random?: number
}

const DEFAULT_COOLDOWN: Record<MascotPriority, number> = {
  high: 8000,
  medium: 20000,
  low: 45000,
}

const DEFAULT_PROBABILITY: Record<MascotPriority, number> = {
  high: 1,
  medium: 0.7,
  low: 0.4,
}

/** Pure frequency policy so it can be unit tested without timers or the DOM. */
export function decideSpeech(input: SpeechDecisionInput): boolean {
  const { entry, now, lastGlobalSpeak, lastEventSpeak, lowPriorityCount, hints, busy, force } = input
  if (force) return true
  if (busy) return false
  if (!hints && entry.priority !== 'high') return false
  if (entry.priority === 'low' && lowPriorityCount >= mascotConfig.maxLowPriorityPerSession) return false

  const globalCooldown = mascotConfig.globalSpeechCooldownMs
  if (now - lastGlobalSpeak < globalCooldown) return false

  const cooldown = entry.cooldownMs ?? DEFAULT_COOLDOWN[entry.priority]
  if (now - lastEventSpeak < cooldown) return false

  const base = entry.probability ?? DEFAULT_PROBABILITY[entry.priority]
  const probability = Math.min(1, Math.max(0, base * mascotConfig.messageFrequency))
  const random = input.random ?? Math.random()
  return random <= probability
}

export function resolveMessages(entry: MascotMessageEntry, context: MascotContext): string[] {
  const messages = typeof entry.messages === 'function' ? entry.messages(context) : entry.messages
  return messages.filter((m) => m && m.trim().length > 0)
}

/** Prefer a message that has not been shown recently. */
export function pickMessage(messages: string[], recent: string[], random = Math.random()): string | null {
  if (messages.length === 0) return null
  const fresh = messages.filter((m) => !recent.includes(m))
  const pool = fresh.length > 0 ? fresh : messages
  return pool[Math.floor(random * pool.length)] ?? pool[0]
}

export function isUiBusy(): boolean {
  if (typeof document === 'undefined') return true
  try {
    if (document.querySelector('.modal-overlay, [role="dialog"], .batch-camera-overlay')) return true
    const active = document.activeElement as HTMLElement | null
    if (active) {
      const tag = active.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) return true
    }
  } catch {
    // ignore
  }
  return false
}

class MascotController {
  private lastGlobalSpeak = 0
  private lastByEvent = new Map<MascotEvent, number>()
  private recentMessages: string[] = []
  private lastClickAt = 0
  private workTimers: ReturnType<typeof setTimeout>[] = []
  private hideTimer: ReturnType<typeof setTimeout> | null = null
  private emotionTimer: ReturnType<typeof setTimeout> | null = null
  private clickIndex = 0

  emit(options: MascotEmitOptions) {
    const store = useMascotStore.getState()
    if (!mascotConfig.enabled || !store.enabled) return

    const entry = MESSAGE_BY_EVENT.get(options.event)
    mascotEventBus.emit(options)
    if (!entry) return

    const context = options.context ?? {}
    const now = Date.now()
    const messages = resolveMessages(entry, context)
    const speak = messages.length > 0 && decideSpeech({
      entry,
      now,
      lastGlobalSpeak: this.lastGlobalSpeak,
      lastEventSpeak: this.lastByEvent.get(options.event) ?? 0,
      lowPriorityCount: store.lowPriorityCount,
      hints: store.hints,
      busy: isUiBusy(),
      force: options.force,
    })

    if (speak) {
      const message = pickMessage(messages, this.recentMessages)
      if (message) {
        this.showMessage(message, entry, options.event, now)
        return
      }
    }

    // Even when we stay quiet, a meaningful expression still plays so the
    // character feels aware without becoming chatty.
    if (entry.priority !== 'low' && !isUiBusy()) {
      store.setEmotion(entry.emotion, entry.animation ?? 'none')
      this.scheduleEmotionReset(entry.emotion)
    }
  }

  private showMessage(message: string, entry: MascotMessageEntry, event: MascotEvent, now: number) {
    const store = useMascotStore.getState()
    store.showMessage(message, entry.emotion, entry.animation ?? 'none')
    this.lastGlobalSpeak = now
    this.lastByEvent.set(event, now)
    this.recentMessages = [message, ...this.recentMessages].slice(0, 6)
    if (entry.priority === 'low') store.countLowPriority()

    const dwell = Math.min(5200, Math.max(2600, 1800 + message.length * 55))
    if (this.hideTimer) clearTimeout(this.hideTimer)
    this.hideTimer = setTimeout(() => {
      useMascotStore.getState().hideBubble()
      this.scheduleEmotionReset(entry.emotion)
    }, dwell)
  }

  private scheduleEmotionReset(emotion: string) {
    if (emotion === 'idle') return
    if (this.emotionTimer) clearTimeout(this.emotionTimer)
    this.emotionTimer = setTimeout(() => {
      const store = useMascotStore.getState()
      if (store.working) return
      store.setEmotion('idle', 'breathe')
    }, 4200)
  }

  /** Call when a long-running operation starts; schedules gentle nudges. */
  beginWork() {
    const store = useMascotStore.getState()
    if (!mascotConfig.enabled || !store.enabled) return
    store.setWorking(true)
    store.setEmotion('working', 'breathe')
    this.clearWorkTimers()
    mascotConfig.longWaitThresholdsMs.forEach((threshold, index) => {
      const timer = setTimeout(() => {
        const state = useMascotStore.getState()
        if (!state.working) return
        const message = LONG_WAIT_MESSAGES[Math.min(index, LONG_WAIT_MESSAGES.length - 1)]
        this.showMessage(message, {
          event: 'ACTION_STARTED',
          emotion: 'working',
          animation: 'breathe',
          priority: 'medium',
          messages: [message],
        }, 'ACTION_STARTED', Date.now())
      }, threshold)
      this.workTimers.push(timer)
    })
  }

  endWork() {
    this.clearWorkTimers()
    const store = useMascotStore.getState()
    if (store.working) store.setEmotion('idle', 'breathe')
    store.setWorking(false)
  }

  /** Real progress (0..1) for the companion's progress ring, or null if unknown. */
  setProgress(value: number | null) {
    useMascotStore.getState().setProgress(value)
  }

  private clearWorkTimers() {
    this.workTimers.forEach(clearTimeout)
    this.workTimers = []
  }

  reactToClick() {
    const store = useMascotStore.getState()
    if (!mascotConfig.enabled || !store.enabled) return
    const now = Date.now()
    if (now - this.lastClickAt < 900) return
    this.lastClickAt = now
    store.bumpInteraction()

    const index = Math.min(this.clickIndex, CLICK_REACTIONS.length - 1)
    this.clickIndex += 1
    const message = CLICK_REACTIONS[index]
    this.showMessage(message, {
      event: 'CLICK_REACTION',
      emotion: index === 0 ? 'surprised' : 'happy',
      animation: index === 0 ? 'pulse' : 'bounce',
      priority: 'high',
      messages: [message],
    }, 'CLICK_REACTION', now)
  }

  /** Test/teardown helper. */
  reset() {
    this.lastGlobalSpeak = 0
    this.lastByEvent.clear()
    this.recentMessages = []
    this.lastClickAt = 0
    this.clickIndex = 0
    this.clearWorkTimers()
    if (this.hideTimer) clearTimeout(this.hideTimer)
    if (this.emotionTimer) clearTimeout(this.emotionTimer)
    this.hideTimer = null
    this.emotionTimer = null
  }
}

export const mascotController = new MascotController()
