import { useState, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Scissors, Trash2, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { usePdfStore } from '../store'
import type { PdfFile } from '../types'

export function Editor({ current }: { current: PdfFile | undefined }) {
  const points = usePdfStore(s => s.points)
  const clearPoints = usePdfStore(s => s.clearPoints)
  const togglePoint = usePdfStore(s => s.togglePoint)
  const [every, setEvery] = useState('')
  
  const currentPoints = current ? points[current.id] ?? [] : []
  const chunks = useMemo(() => {
    if (!current) return []
    return [0, ...currentPoints, current.pages].slice(0, -1).map((start, i) => ({ 
      start: start + 1, 
      end: [...currentPoints, current.pages][i] 
    }))
  }, [current, currentPoints])

  function applyEvery() { 
    if (!current) return; 
    const n = Number(every); 
    if (!Number.isInteger(n) || n < 1) return toast.error('Enter a whole number of pages.'); 
    clearPoints(current.id); 
    for (let page = n; page < current.pages; page += n) togglePoint(current.id, page) 
  }

  if (!current) return null

  return (
    <aside className="editor">
      <div className="panelHeading">
        <span>SPLIT PLAN</span>
        <button className="editor-clear" onClick={() => clearPoints(current.id)}>Clear</button>
      </div>
      <div className="splitSummary">
        <Scissors />
        <b>{currentPoints.length || 'No'} split {currentPoints.length === 1 ? 'point' : 'points'}</b>
        <small>{chunks.length} files will be created</small>
      </div>
      <div className="splitList">
        <AnimatePresence initial={false}>
          {currentPoints.map((point) => (
            <motion.div 
              layout
              initial={{ opacity: 0, x: 20, height: 0, marginBottom: 0 }} 
              animate={{ opacity: 1, x: 0, height: 'auto', marginBottom: 6 }} 
              exit={{ opacity: 0, x: -20, height: 0, marginBottom: 0 }} 
              key={point} 
              className="splitPoint"
            >
              <span>After page <b>{point}</b></span>
              <button className="editor-remove" onClick={() => togglePoint(current.id, point)} aria-label={`Remove split after page ${point}`}>
                <Trash2 />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div className="auto">
        <span>QUICK SPLIT</span>
        <div>
          <input 
            value={every} 
            onChange={(event) => setEvery(event.target.value)} 
            inputMode="numeric" 
            placeholder="Every N pages" 
          />
          <button className="editor-quick-split" onClick={applyEvery}><Zap /></button>
        </div>
      </div>
      <div className="preview">
        <span>OUTPUT PREVIEW</span>
        <AnimatePresence>
          {chunks.map((chunk) => (
            <motion.div 
              layout
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              key={chunk.start}
            >
              {current.name.replace(/\.pdf$/i, '')}_{chunk.start}-{chunk.end}.pdf 
              <small>{chunk.start}–{chunk.end}</small>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </aside>
  )
}
