import { useMemo, useState, useEffect, RefObject } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Scissors } from 'lucide-react'
import { PagePreview } from '../PagePreview'
import { usePdfStore } from '../store'
import type { PdfFile } from '../types'

const INITIAL_PAGES = 24

export function Viewer({ current, mainRef }: { current: PdfFile | undefined, mainRef: RefObject<HTMLElement | null> }) {
  const { activeTool, points, togglePoint } = usePdfStore()
  const [shownPages, setShownPages] = useState(INITIAL_PAGES)
  const currentPoints = current ? points[current.id] ?? [] : []

  useEffect(() => setShownPages(INITIAL_PAGES), [current?.id])

  if (!current) return <section className="viewer" ref={mainRef} />

  const pages = Array.from({ length: Math.min(shownPages, current.pages) }, (_, i) => i + 1)

  return (
    <section className="viewer" ref={mainRef}>
      <div className="viewerTop">
        <div style={{ minWidth: 0 }}>
          <span className="eyebrow">ACTIVE DOCUMENT</span>
          <h2 className="clamp-2">{current.name}</h2>
        </div>
        <span className="pageCount">{current.pages} PAGES</span>
      </div>
      {activeTool === 'split' && (
        <div className="hint">
          <Scissors /> click the space below the page to place a cut
        </div>
      )}
      <motion.div layout className="pageGrid">
        <AnimatePresence>
          {pages.map((page) => (
            <motion.div 
              layout 
              initial={{ opacity: 0, y: 20 }} 
              animate={{ opacity: 1, y: 0 }} 
              transition={{ duration: 0.3, type: "spring", bounce: 0.2 }}
              className="pageWrap" 
              key={page}
            >
              <motion.div whileHover={{ y: -4, scale: 1.01, boxShadow: 'var(--shadow-lg)' }} className="page">
                <PagePreview file={current.file} pageNumber={page} />
                <small>PAGE {page}</small>
              </motion.div>
              {page < current.pages && (
                <button 
                  className={`boundary ${currentPoints.includes(page) ? 'marked' : ''}`} 
                  aria-label={`Split after page ${page}`} 
                  onClick={() => togglePoint(current.id, page)}
                >
                  <div className="boundary-line" />
                  <div className="boundary-icon"><Scissors size={16} strokeWidth={2.5} /></div>
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </motion.div>
      {shownPages < current.pages && (
        <button className="loadMore" onClick={() => setShownPages((count) => Math.min(count + INITIAL_PAGES, current.pages))}>
          Show next {Math.min(INITIAL_PAGES, current.pages - shownPages)} pages
        </button>
      )}
    </section>
  )
}
