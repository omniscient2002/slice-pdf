import { useEffect, useRef, useState, RefObject } from 'react'
import { CropOptions } from '../../services/pdfCrop'
import { PagePreview } from '../../PagePreview'
import type { PdfFile } from '../../types'
import { motion } from 'framer-motion'

export function CropViewer({ 
  current, 
  options, 
  setOptions,
  mainRef 
}: { 
  current: PdfFile | undefined, 
  options: CropOptions, 
  setOptions: (opt: CropOptions) => void,
  mainRef: RefObject<HTMLElement | null> 
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  
  // Drag state
  const [activeHandle, setActiveHandle] = useState<string | null>(null)
  const isDragging = useRef(false)
  const dragStartPos = useRef({ x: 0, y: 0 })
  const startOptions = useRef<CropOptions>({ ...options })

  if (!current) return <section className="viewer" ref={mainRef} />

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

  return (
    <section className="viewer" ref={mainRef}>
      <div className="viewerTop">
        <div>
          <span className="eyebrow">CROP DOCUMENT</span>
          <h2>{current.name}</h2>
        </div>
        <span className="pageCount">PAGE 1 PREVIEW</span>
      </div>
      
      <div className="pageGrid" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <div className="crop-preview-wrap">
          <motion.div
            className="page"
            style={{ position: 'relative', overflow: 'hidden' }}
            ref={containerRef}
          >
            {/* The underlying PDF page preview */}
            <PagePreview file={current.file} pageNumber={1} />
            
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
