import { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { X } from 'lucide-react'

interface SpeechBubbleProps {
  message: ReactNode
  reducedMotion: boolean
  onDismiss: () => void
  actions?: ReactNode
  tone?: 'default' | 'calm'
}

export function SpeechBubble({ message, reducedMotion, onDismiss, actions, tone = 'default' }: SpeechBubbleProps) {
  return (
    <motion.div
      className={`mascot-bubble${tone === 'calm' ? ' mascot-bubble-calm' : ''}`}
      role="status"
      aria-live="polite"
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
      animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
      transition={{ duration: reducedMotion ? 0.15 : 0.28, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="mascot-bubble-body">{message}</div>
      {actions && <div className="mascot-bubble-actions">{actions}</div>}
      <button className="mascot-bubble-close" onClick={onDismiss} aria-label="Dismiss message">
        <X size={13} strokeWidth={2.5} />
      </button>
      <span className="mascot-bubble-tail" aria-hidden="true" />
    </motion.div>
  )
}
