import type { MascotEmitOptions } from './types'

type Listener = (options: MascotEmitOptions) => void

/**
 * Tiny synchronous event bus. The controller emits here after applying the
 * frequency policy; anything (debug panel, tests, future analytics) can listen
 * without coupling to React.
 */
class EventBus {
  private listeners = new Set<Listener>()

  on(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  emit(options: MascotEmitOptions) {
    for (const listener of this.listeners) {
      try {
        listener(options)
      } catch (err) {
        console.error('Mascot event listener failed', err)
      }
    }
  }
}

export const mascotEventBus = new EventBus()
