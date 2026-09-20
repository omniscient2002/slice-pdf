import { LoaderCircle, Trash2 } from 'lucide-react'
import { ReactNode, useEffect, useRef } from 'react'
import { Upload } from '../Upload'
import { usePdfStore } from '../../store'
import { mascot } from '../../mascot'
import { forgetPreview } from '../../services/previewCache'

interface ToolFooterProps {
  isProcessing?: boolean
  processIcon?: ReactNode
  processLabel?: string
  onProcess?: () => void
  onClear?: () => void
  onCancel?: () => void
  showUpload?: boolean
  processDisabled?: boolean
  progress?: number
}

export function ToolFooter({
  isProcessing,
  processIcon,
  processLabel,
  onProcess,
  onClear,
  onCancel,
  showUpload = false,
  processDisabled = false,
  progress
}: ToolFooterProps) {
  const files = usePdfStore(s => s.files)
  const reset = usePdfStore(s => s.reset)
  const footerRef = useRef<HTMLElement>(null)

  function startOver() {
    if (onClear) onClear()
    files.forEach((file) => forgetPreview(file.file))
    reset()
  }

  // Publish the footer's rendered height so workspace padding can prevent overlap
  useEffect(() => {
    const el = footerRef.current
    if (!el) return
    const update = () => {
      document.documentElement.style.setProperty('--tool-footer-height', `${el.offsetHeight}px`)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => {
      observer.disconnect()
      document.documentElement.style.removeProperty('--tool-footer-height')
    }
  }, [])

  const isWorking = isProcessing
  const isDisabled = processDisabled

  // Tell the companion when a real operation starts and finishes so it can show
  // a working expression (and only nudge if the wait is genuinely long).
  const wasProcessing = useRef(false)
  useEffect(() => {
    if (isProcessing && !wasProcessing.current) {
      wasProcessing.current = true
      mascot.beginWork()
    } else if (!isProcessing && wasProcessing.current) {
      wasProcessing.current = false
      mascot.endWork()
    }
  }, [isProcessing])

  // Never leave the companion stuck in its "working" state if the tool unmounts.
  useEffect(() => () => {
    if (wasProcessing.current) {
      wasProcessing.current = false
      mascot.endWork()
    }
  }, [])

  // Feed real progress to the companion's progress ring (never faked).
  useEffect(() => {
    if (!isProcessing) {
      mascot.setProgress(null)
      return
    }
    mascot.setProgress(typeof progress === 'number' ? progress : null)
  }, [isProcessing, progress])

  return (
    <footer ref={footerRef} className="toolFooter" aria-busy={isWorking}>
      {showUpload && <Upload compact />}
      <div className="footerActions">
        <button className="secondary footer-clear" onClick={startOver} disabled={isWorking} aria-label="Clear files" title="Clear files">
          <Trash2 size={18} />
          <span className="footer-clear-label">Clear</span>
        </button>
        {isWorking && onCancel && (
          <button className="danger footer-cancel" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button className="primary footer-process" onClick={onProcess} disabled={isWorking || isDisabled}>
          {isWorking && progress !== undefined && (
            <div className="footer-progress" style={{ width: `${progress * 100}%` }} />
          )}
          <span className="footer-process-content">
            {isWorking && progress === undefined ? <LoaderCircle className="spin" /> : processIcon}
            {processLabel}
          </span>
        </button>
      </div>
      <div role="status" aria-live="polite" aria-atomic="true" className="visually-hidden">
        {isWorking && processLabel ? processLabel : ''}
      </div>
    </footer>
  )
}
