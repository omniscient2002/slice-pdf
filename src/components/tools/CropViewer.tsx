import { useEffect, useRef, useState, RefObject } from 'react'
import { CropOptions, getPageDimensions } from '../../services/pdfCrop'
import { PagePreview } from '../../PagePreview'
import { usePdfStore } from '../../store'
import type { PdfFile } from '../../types'
import { motion } from 'framer-motion'

const NO_CROP: CropOptions = { topPercent: 0, bottomPercent: 0, leftPercent: 0, rightPercent: 0 }

export function CropViewer({ 
  current, 
  mainRef 
}: { 
  current: PdfFile | undefined, 
  mainRef: RefObject<HTMLElement | null> 
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  const cropOptions = usePdfStore(s => s.cropOptions)
  const setCropOptions = usePdfStore(s => s.setCropOptions)
  
  // Drag state
  const [activeHandle, setActiveHandle] = useState<string | null>(null)
  const isDragging = useRef(false)
  const dragStartPos = useRef({ x: 0, y: 0 })
  const startOptions = useRef<CropOptions>({ ...NO_CROP })

  // Page navigation + real page dimensions (in points)
  const [pageNumber, setPageNumber] = useState(1)
  const [pageDims, setPageDims] = useState<{ width: number; height: number }[]>([])
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 })

  // Load the real page dimensions so the crop box maps to the actual page,
  // and reset navigation whenever the active document changes.
  useEffect(() => {
    setPageNumber(1)
    setPageDims([])
    if (!current) return
    let cancelled = false
    getPageDimensions(current).then((dims) => {
      if (!cancelled) setPageDims(dims)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [current])

  // Track the available space so the page (and its crop overlay) always fit.
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect
      setStageSize({ width: rect.width, height: rect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [current?.id])

  if (!current) return <section className="viewer crop-viewer" ref={mainRef} />

  const currentDims = pageDims[pageNumber - 1]
  const pageRatio = currentDims ? currentDims.width / currentDims.height : 1 / 1.414

  const options = current ? (cropOptions[current.id]?.[pageNumber] ?? NO_CROP) : NO_CROP
  const setOptions = (next: CropOptions) => {
    if (current) setCropOptions(current.id, pageNumber, next)
  }

  // Fit the page within the available stage while preserving its true aspect ratio.
  const pageBox = (() => {
    if (!currentDims) return { width: '100%', height: 'auto' }
    const availableWidth = Math.max(stageSize.width - 48, 0)
    const availableHeight = Math.max(stageSize.height - 48, 0)
    if (availableWidth <= 0 || availableHeight <= 0) return { width: '100%', height: 'auto' }
    const scale = Math.min(availableWidth / currentDims.width, availableHeight / currentDims.height)
    return { width: Math.max(currentDims.width * scale, 1), height: Math.max(currentDims.height * scale, 1) }
  })()

  const handlePointerDown = (e: React.PointerEvent, handle: string) => {
    e.preventDefault()
    e.stopPropagation()
    setActiveHandle(handle)
    isDragging.current = true
    dragStartPos.current = { x: e.clientX, y: e.clientY }
    startOptions.current = { ...options }
    // Pointer capture to continue receiving events even outside the container
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging.current || !activeHandle || !containerRef.current) return
    
    const containerRect = containerRef.current.getBoundingClientRect()
    
    // Calculate delta as a percentage of the container size
    const deltaX = (e.clientX - dragStartPos.current.x) / containerRect.width
    const deltaY = (e.clientY - dragStartPos.current.y) / containerRect.height

    let { topPercent, bottomPercent, leftPercent, rightPercent } = startOptions.current

    if (activeHandle.includes('n')) {
      topPercent = Math.max(0, Math.min(1 - bottomPercent - 0.05, startOptions.current.topPercent + deltaY))
    }
    if (activeHandle.includes('s')) {
      bottomPercent = Math.max(0, Math.min(1 - topPercent - 0.05, startOptions.current.bottomPercent - deltaY))
    }
    if (activeHandle.includes('w')) {
      leftPercent = Math.max(0, Math.min(1 - rightPercent - 0.05, startOptions.current.leftPercent + deltaX))
    }
    if (activeHandle.includes('e')) {
      rightPercent = Math.max(0, Math.min(1 - leftPercent - 0.05, startOptions.current.rightPercent - deltaX))
    }

    if (activeHandle === 'move') {
      const moveY = Math.max(-startOptions.current.topPercent, Math.min(startOptions.current.bottomPercent, deltaY))
      const moveX = Math.max(-startOptions.current.leftPercent, Math.min(startOptions.current.rightPercent, deltaX))
      
      topPercent = startOptions.current.topPercent + moveY
      bottomPercent = startOptions.current.bottomPercent - moveY
      leftPercent = startOptions.current.leftPercent + moveX
      rightPercent = startOptions.current.rightPercent - moveX
    }

    setOptions({ topPercent, bottomPercent, leftPercent, rightPercent })
  }

  const handlePointerUp = (e: React.PointerEvent) => {
    isDragging.current = false
    setActiveHandle(null)
    ;(e.target as HTMLElement).releasePointerCapture(e.pointerId)
  }

  // Convert percentages to CSS
  const cropBoxStyle: React.CSSProperties = {
    position: 'absolute',
    top: `${options.topPercent * 100}%`,
    bottom: `${options.bottomPercent * 100}%`,
    left: `${options.leftPercent * 100}%`,
    right: `${options.rightPercent * 100}%`,
    border: '2px solid var(--color-accent)',
    boxShadow: 'none',
    cursor: 'move',
    touchAction: 'none'
  }

  const handleStyle = (pos: string): React.CSSProperties => {
    const size = 16
    const offset = -8
    const base: React.CSSProperties = {
      position: 'absolute',
      width: size,
      height: size,
      backgroundColor: 'var(--bg-surface)',
      border: '2px solid var(--color-accent)',
      borderRadius: 'var(--radius-full)',
      touchAction: 'none'
    }
    if (pos === 'nw') return { ...base, top: offset, left: offset, cursor: 'nwse-resize' }
    if (pos === 'ne') return { ...base, top: offset, right: offset, cursor: 'nesw-resize' }
    if (pos === 'sw') return { ...base, bottom: offset, left: offset, cursor: 'nesw-resize' }
    if (pos === 'se') return { ...base, bottom: offset, right: offset, cursor: 'nwse-resize' }
    if (pos === 'n') return { ...base, top: offset, left: '50%', transform: 'translateX(-50%)', cursor: 'ns-resize' }
    if (pos === 's') return { ...base, bottom: offset, left: '50%', transform: 'translateX(-50%)', cursor: 'ns-resize' }
    if (pos === 'e') return { ...base, top: '50%', right: offset, transform: 'translateY(-50%)', cursor: 'ew-resize' }
    if (pos === 'w') return { ...base, top: '50%', left: offset, transform: 'translateY(-50%)', cursor: 'ew-resize' }
    return base
  }

  const totalPages = Math.max(current.pages, pageDims.length || 1)

  return (
    <section className="viewer crop-viewer" ref={mainRef}>
      <div className="viewerTop">
        <div>
          <span className="eyebrow">CROP DOCUMENT</span>
          <h2>{current.name}</h2>
        </div>
        <div className="edit-canvas-nav">
          <button
            disabled={pageNumber <= 1}
            onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
            className="secondary"
            style={{ padding: '4px 12px' }}
          >
            Prev
          </button>
          <span>Page {pageNumber} of {totalPages}</span>
          <button
            disabled={pageNumber >= totalPages}
            onClick={() => setPageNumber((p) => Math.min(totalPages, p + 1))}
            className="secondary"
            style={{ padding: '4px 12px' }}
          >
            Next
          </button>
        </div>
      </div>
      
      <div ref={stageRef} className="pageGrid" style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', padding: '24px' }}>
        <div className="crop-preview-wrap">
          <motion.div
            className="page"
            style={{ position: 'relative', overflow: 'hidden', aspectRatio: `${pageRatio}`, width: pageBox.width, height: pageBox.height, maxWidth: 'none', maxHeight: 'none' }}
            ref={containerRef}
          >
            {/* The underlying PDF page preview */}
            <PagePreview file={current.file} pageNumber={pageNumber} />
            
            {/* The crop box overlay */}
            <div 
              style={cropBoxStyle}
              onPointerDown={(e) => handlePointerDown(e, 'move')}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              <div className="crop-handle" style={handleStyle('nw')} onPointerDown={(e) => handlePointerDown(e, 'nw')} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} />
              <div className="crop-handle" style={handleStyle('ne')} onPointerDown={(e) => handlePointerDown(e, 'ne')} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} />
              <div className="crop-handle" style={handleStyle('sw')} onPointerDown={(e) => handlePointerDown(e, 'sw')} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} />
              <div className="crop-handle" style={handleStyle('se')} onPointerDown={(e) => handlePointerDown(e, 'se')} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} />
              <div className="crop-handle" style={handleStyle('n')} onPointerDown={(e) => handlePointerDown(e, 'n')} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} />
              <div className="crop-handle" style={handleStyle('s')} onPointerDown={(e) => handlePointerDown(e, 's')} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} />
              <div className="crop-handle" style={handleStyle('e')} onPointerDown={(e) => handlePointerDown(e, 'e')} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} />
              <div className="crop-handle" style={handleStyle('w')} onPointerDown={(e) => handlePointerDown(e, 'w')} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} />
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  )
}
