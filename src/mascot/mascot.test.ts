import { describe, it, expect, beforeEach } from 'vitest'
import { decideSpeech, pickMessage, resolveMessages, isUiBusy } from './MascotController'
import { MESSAGE_BY_EVENT, CLICK_REACTIONS, LONG_WAIT_MESSAGES } from './messages'
import { useMascotStore } from './useMascotStore'
import { mascotConfig } from './mascot.config'
import type { MascotMessageEntry } from './types'

const baseEntry: MascotMessageEntry = {
  event: 'FILE_UPLOADED',
  emotion: 'happy',
  priority: 'medium',
  messages: ['hello'],
}

describe('mascot frequency policy', () => {
  const now = 1_000_000

  it('never speaks while the UI is busy', () => {
    expect(decideSpeech({
      entry: baseEntry, now, lastGlobalSpeak: 0, lastEventSpeak: 0,
      lowPriorityCount: 0, hints: true, busy: true,
    })).toBe(false)
  })

  it('force bypasses every guard', () => {
    expect(decideSpeech({
      entry: baseEntry, now, lastGlobalSpeak: now, lastEventSpeak: now,
      lowPriorityCount: 99, hints: false, busy: true, force: true,
    })).toBe(true)
  })

  it('respects the global cooldown', () => {
    expect(decideSpeech({
      entry: baseEntry, now, lastGlobalSpeak: now - 100, lastEventSpeak: 0,
      lowPriorityCount: 0, hints: true, busy: false,
    })).toBe(false)
  })

  it('respects the per-event cooldown', () => {
    expect(decideSpeech({
      entry: baseEntry, now, lastGlobalSpeak: 0, lastEventSpeak: now - 100,
      lowPriorityCount: 0, hints: true, busy: false,
    })).toBe(false)
  })

  it('suppresses non-high priority messages when tips are off', () => {
    expect(decideSpeech({
      entry: baseEntry, now, lastGlobalSpeak: 0, lastEventSpeak: 0,
      lowPriorityCount: 0, hints: false, busy: false,
    })).toBe(false)
  })

  it('still allows high priority messages when tips are off', () => {
    const high = { ...baseEntry, priority: 'high' as const, probability: 1 }
    expect(decideSpeech({
      entry: high, now, lastGlobalSpeak: 0, lastEventSpeak: 0,
      lowPriorityCount: 0, hints: false, busy: false, random: 0.5,
    })).toBe(true)
  })

  it('caps low priority messages per session', () => {
    const low = { ...baseEntry, priority: 'low' as const, probability: 1 }
    expect(decideSpeech({
      entry: low, now, lastGlobalSpeak: 0, lastEventSpeak: 0,
      lowPriorityCount: mascotConfig.maxLowPriorityPerSession, hints: true, busy: false, random: 0,
    })).toBe(false)
  })

  it('uses probability to occasionally stay quiet', () => {
    const low = { ...baseEntry, priority: 'low' as const, probability: 0.3 }
    expect(decideSpeech({
      entry: low, now, lastGlobalSpeak: 0, lastEventSpeak: 0,
      lowPriorityCount: 0, hints: true, busy: false, random: 0.9,
    })).toBe(false)
  })
})

describe('mascot message selection', () => {
  it('resolves function messages from context', () => {
    const entry = MESSAGE_BY_EVENT.get('PAGE_ENTER')!
    const messages = resolveMessages(entry, { path: '/merge-pdf' })
    expect(messages.length).toBeGreaterThan(0)
    expect(messages.join(' ')).toMatch(/stack/i)
  })

  it('prefers a message that has not been shown recently', () => {
    const picked = pickMessage(['a', 'b', 'c'], ['a', 'b'], 0)
    expect(picked).toBe('c')
  })

  it('falls back to the full pool when everything is recent', () => {
    const picked = pickMessage(['a', 'b'], ['a', 'b'], 0.5)
    expect(['a', 'b']).toContain(picked)
  })

  it('returns null for an empty message list', () => {
    expect(pickMessage([], [])).toBeNull()
  })

  it('has escalating click reactions', () => {
    expect(CLICK_REACTIONS.length).toBeGreaterThanOrEqual(3)
    expect(new Set(CLICK_REACTIONS).size).toBe(CLICK_REACTIONS.length)
  })

  it('has long-wait nudges that never claim failure', () => {
    expect(LONG_WAIT_MESSAGES.length).toBeGreaterThanOrEqual(3)
    for (const message of LONG_WAIT_MESSAGES) {
      expect(message.toLowerCase()).not.toMatch(/fail|error|broke/)
    }
  })

  it('never throws when the DOM is unavailable or partial', () => {
    expect(typeof isUiBusy()).toBe('boolean')
  })
})

describe('mascot preferences', () => {
  beforeEach(() => {
    const store: Record<string, string> = {}
    ;(globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v },
      removeItem: (k: string) => { delete store[k] },
      clear: () => { for (const k of Object.keys(store)) delete store[k] },
    }
  })

  it('persists enabled and hints preferences', () => {
    useMascotStore.getState().setEnabled(false)
    useMascotStore.getState().setHints(false)
    expect((globalThis as any).localStorage.getItem('mascotEnabled')).toBe('false')
    expect((globalThis as any).localStorage.getItem('mascotHints')).toBe('false')
    // Restore for other tests.
    useMascotStore.getState().setEnabled(true)
    useMascotStore.getState().setHints(true)
  })

  it('records interactions', () => {
    const before = useMascotStore.getState().interactionCount
    useMascotStore.getState().bumpInteraction()
    expect(useMascotStore.getState().interactionCount).toBe(before + 1)
    expect((globalThis as any).localStorage.getItem('mascotInteractionCount')).toBe(String(before + 1))
  })

  it('shows and hides the speech bubble', () => {
    useMascotStore.getState().showMessage('hi', 'happy', 'bounce')
    expect(useMascotStore.getState().bubbleVisible).toBe(true)
    useMascotStore.getState().hideBubble()
    expect(useMascotStore.getState().bubbleVisible).toBe(false)
  })
})
