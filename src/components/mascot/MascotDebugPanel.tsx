import { useState } from 'react'
import { Bug, X } from 'lucide-react'
import { mascot, useMascotStore } from '../../mascot'
import type { Emotion, MascotEvent } from '../../mascot/types'

const EMOTIONS: Emotion[] = [
  'idle', 'happy', 'excited', 'curious', 'thinking', 'confused', 'surprised',
  'celebrating', 'sleepy', 'worried', 'working', 'loading', 'success', 'error',
  'welcoming', 'encouraging', 'waving',
]

const EVENTS: MascotEvent[] = [
  'FIRST_VISIT', 'RETURNING_VISIT', 'PAGE_ENTER', 'FILE_UPLOADED', 'FILE_UPLOAD_FAILED',
  'ACTION_STARTED', 'ACTION_SUCCESS', 'ACTION_FAILED', 'FILE_PROCESSED', 'FILE_DOWNLOADED',
  'EMPTY_STATE', 'LONG_IDLE', 'ERROR_OCCURRED', 'MILESTONE', 'SETTINGS_CHANGED',
]

/** Development-only inspector. Never rendered in production builds. */
export function MascotDebugPanel() {
  const [open, setOpen] = useState(false)
  const emotion = useMascotStore((s) => s.emotion)
  const working = useMascotStore((s) => s.working)
  const lowPriorityCount = useMascotStore((s) => s.lowPriorityCount)

  if (!open) {
    return (
      <button className="mascot-debug-toggle" onClick={() => setOpen(true)} aria-label="Open mascot debug panel">
        <Bug size={12} /> mascot
      </button>
    )
  }

  return (
    <div className="mascot-debug" role="dialog" aria-label="Mascot debug panel">
      <div className="mascot-debug-head">
        <strong>Mascot debug</strong>
        <button onClick={() => setOpen(false)} aria-label="Close debug panel"><X size={13} /></button>
      </div>
      <p className="mascot-debug-state">
        emotion: {emotion} · working: {String(working)} · low: {lowPriorityCount}
      </p>
      <div className="mascot-debug-group">
        <span>Emotions</span>
        <div className="mascot-debug-grid">
          {EMOTIONS.map((e) => (
            <button key={e} onClick={() => useMascotStore.getState().setEmotion(e, 'bounce')}>{e}</button>
          ))}
        </div>
      </div>
      <div className="mascot-debug-group">
        <span>Events</span>
        <div className="mascot-debug-grid">
          {EVENTS.map((e) => (
            <button key={e} onClick={() => mascot.emit({ event: e, force: true, context: { path: '/' } })}>{e}</button>
          ))}
        </div>
      </div>
    </div>
  )
}
