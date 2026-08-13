import { useState, useRef } from 'react'
import { Download, Type, Square, Circle, PenTool, Highlighter, LoaderCircle, Check, X } from 'lucide-react'
import { toast } from 'sonner'
import { applyAnnotations } from '../../services/pdfEdit'
import { download, readPdf } from '../../pdf'
import { usePdfStore } from '../../store'
import { Upload } from '../Upload'
import { Queue } from '../Queue'
import { PagePreview } from '../../PagePreview'
import type { AnnotationItem } from '../../types'

type ToolMode = 'none' | 'text' | 'rect' | 'circle' | 'highlight' | 'draw'

export function EditAnnotateView() {
  const { files, activeId, reset, setTool, updateFile } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<any>(null)
  
  const current = files.find((file) => file.id === activeId)
  
  const [currentPage, setCurrentPage] = useState(1)
  const [mode, setMode] = useState<ToolMode>('none')
  const [annotations, setAnnotations] = useState<AnnotationItem[]>([])
  const [color, setColor] = useState('var(--danger)')
  
  // Interactive overlay state
  const overlayRef = useRef<HTMLDivElement>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [currentDraw, setCurrentDraw] = useState<{x: number, y: number, w: number, h: number} | null>(null)
  const [currentPath, setCurrentPath] = useState<{x: number, y: number}[]>([])

  const handlePointerDown = (e: React.PointerEvent) => {
    if (mode === 'none') return
    const rect = overlayRef.current?.getBoundingClientRect()
    if (!rect) return
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    
    if (mode === 'text') {
      const text = window.prompt('Enter text:')
      if (text) {
        setAnnotations(prev => [...prev, {
          id: crypto.randomUUID(),
          pageIndex: currentPage,
          type: 'text',
          x,
          y: y - 16, // Adjust roughly for baseline
          content: text,
          color,
          height: 16 // font size
        }])
      }
      setMode('none')
    } else if (mode === 'draw' || mode === 'highlight') {
      setIsDrawing(true)
      setCurrentPath([{x, y}])
    } else {
      setIsDrawing(true)
      setCurrentDraw({ x, y, w: 0, h: 0 })
    }
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDrawing || mode === 'none' || mode === 'text') return
    const rect = overlayRef.current?.getBoundingClientRect()
    if (!rect) return
    const currentX = e.clientX - rect.left
    const currentY = e.clientY - rect.top
    
    if (mode === 'draw' || mode === 'highlight') {
      setCurrentPath(prev => [...prev, {x: currentX, y: currentY}])
    } else if (currentDraw) {
      setCurrentDraw({
        x: Math.min(currentDraw.x, currentX),
        y: Math.min(currentDraw.y, currentY),
        w: Math.abs(currentX - currentDraw.x),
        h: Math.abs(currentY - currentDraw.y)
      })
    }
  }

  const handlePointerUp = () => {
    if (!isDrawing) return
    setIsDrawing(false)
    
    if (mode === 'draw' || mode === 'highlight') {
      if (currentPath.length > 2) {
        const pathData = 'M ' + currentPath.map(p => `${p.x} ${p.y}`).join(' L ')
        setAnnotations(prev => [...prev, {
          id: crypto.randomUUID(),
          pageIndex: currentPage,
          type: mode,
          x: 0, y: 0, width: 0, height: 0,
          content: pathData,
          color
        }])
      }
      setCurrentPath([])
    } else if (currentDraw) {
      if (currentDraw.w > 5 && currentDraw.h > 5) {
        setAnnotations(prev => [...prev, {
          id: crypto.randomUUID(),
          pageIndex: currentPage,
          type: mode as any,
          x: currentDraw.x,
          y: currentDraw.y,
          width: currentDraw.w,
          height: currentDraw.h,
          color
        }])
      }
      setCurrentDraw(null)
    }
    setMode('none')
  }

  async function processAnnotations() {
    if (!current) return
    setWorking(true)
    try {
      const output = await applyAnnotations(current, annotations)
      
      const newPdfFile = { 
        ...current, 
        file: new File([output.bytes as any], output.name, { type: output.type }),
        size: output.bytes.length,
        pages: await readPdf(new File([output.bytes as any], output.name, { type: output.type }))
      }
      
      updateFile(current.id, newPdfFile)
      setAnnotations([])
      toast.success('Annotations applied and saved!')
    } catch (e) {
      console.error(e)
      toast.error('Failed to apply annotations.')
    } finally {
      setWorking(false)
    }
  }

  if (result) {
    return (
      <div className="toolEmptyState">
        <div className="toolHero">
          <div style={{ background: 'var(--success)', color: 'white', width: 64, height: 64, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
            <Check size={32} />
          </div>
          <h2>Document Ready!</h2>
          <p>Your annotations have been flattened into the PDF.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32 }}>
            <button className="secondary" onClick={() => setResult(null)}>← Back to Editor</button>
            <button className="secondary" onClick={() => { reset(); setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { reset(); setResult(null); setAnnotations([]) }}>Annotate Another</button>
            <button className="primary" onClick={() => download(result.name, result.bytes, result.type)}>
              <Download size={18} style={{ marginRight: 8 }} /> Download PDF
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!current) {
    return (
      <div className="toolEmptyState">
        <div className="toolHero">
          <h2>Edit & Annotate</h2>
          <p>Add text, shapes, highlights, and draw directly on your PDF.</p>
          <Upload />
        </div>
      </div>
    )
  }

  const pageAnnotations = annotations.filter(a => a.pageIndex === currentPage)

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-edit">
        
        <Queue files={files} activeId={activeId} />
        
        {/* Toolbar */}
        <div style={{ background: 'var(--bg-surface)', borderRight: '1px solid rgba(255,255,255,0.05)', padding: 20 }}>
          <h3 style={{ margin: '0 0 16px 0', fontSize: 14 }}>Tools</h3>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button 
              className={`toolOption ${mode === 'text' ? 'active' : ''}`}
              onClick={() => setMode(mode === 'text' ? 'none' : 'text')}
            >
              <Type size={16} /> Add Text
            </button>
            <button 
              className={`toolOption ${mode === 'rect' ? 'active' : ''}`}
              onClick={() => setMode(mode === 'rect' ? 'none' : 'rect')}
            >
              <Square size={16} /> Draw Rectangle
            </button>
            <button 
              className={`toolOption ${mode === 'circle' ? 'active' : ''}`}
              onClick={() => setMode(mode === 'circle' ? 'none' : 'circle')}
            >
              <Circle size={16} /> Draw Circle
            </button>
            <button 
              className={`toolOption ${mode === 'highlight' ? 'active' : ''}`}
              onClick={() => setMode(mode === 'highlight' ? 'none' : 'highlight')}
            >
              <Highlighter size={16} /> Highlight
            </button>
            <button 
              className={`toolOption ${mode === 'draw' ? 'active' : ''}`}
              onClick={() => setMode(mode === 'draw' ? 'none' : 'draw')}
            >
              <PenTool size={16} /> Draw
            </button>
          </div>

          <h3 style={{ margin: '24px 0 16px 0', fontSize: 14 }}>Color</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {['var(--danger)', '#3b82f6', 'var(--success)', 'var(--warning)', '#000000', 'var(--white)'].map(c => (
              <button 
                key={c}
                onClick={() => setColor(c)}
                style={{ 
                  width: 24, height: 24, borderRadius: '50%', background: c, 
                  border: color === c ? '2px solid white' : '1px solid rgba(255,255,255,0.2)',
                  padding: 0
                }}
              />
            ))}
          </div>
          
          <h3 style={{ margin: '24px 0 16px 0', fontSize: 14 }}>Annotations ({annotations.length})</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {annotations.map(ann => (
              <div key={ann.id} style={{ display: 'flex', justifyContent: 'space-between', background: 'var(--border-subtle)', padding: '6px 10px', borderRadius: 'var(--radius)', fontSize: 12 }}>
                <span>{ann.type} (Pg {ann.pageIndex})</span>
                <button onClick={() => setAnnotations(prev => prev.filter(a => a.id !== ann.id))} style={{ color: 'var(--danger)', padding: 0, background: 'transparent' }}><X size={14} /></button>
              </div>
            ))}
          </div>
        </div>

        {/* Canvas Area */}
        <div style={{ display: 'flex', flexDirection: 'column', background: 'var(--bg-base)', overflow: 'hidden' }}>
          
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 24px', background: 'var(--bg-glass)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
            <span className="eyebrow clamp-1" style={{ minWidth: 0, flex: 1, paddingRight: 16 }}>{current.name}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <button disabled={currentPage <= 1} onClick={() => setCurrentPage(p => p - 1)} className="secondary" style={{ padding: '4px 12px' }}>Prev</button>
              <span>Page {currentPage} of {current.pages}</span>
              <button disabled={currentPage >= current.pages} onClick={() => setCurrentPage(p => p + 1)} className="secondary" style={{ padding: '4px 12px' }}>Next</button>
            </div>
          </div>

          <div style={{ flex: 1, padding: 40, overflowY: 'auto', display: 'grid', placeItems: 'center' }}>
            <div 
              style={{ 
                position: 'relative', 
                boxShadow: 'none',
                cursor: mode !== 'none' ? 'crosshair' : 'default'
              }}
            >
              <div style={{ pointerEvents: 'none' }}>
                <PagePreview file={current.file} pageNumber={currentPage} />
              </div>
              
              {/* Interactive Overlay */}
              <div 
                ref={overlayRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                style={{ position: 'absolute', inset: 0, touchAction: 'none' }}
              >
                {pageAnnotations.map(ann => {
                  if (ann.type === 'draw' || ann.type === 'highlight') {
                    return (
                      <svg key={ann.id} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
                        <path 
                          d={ann.content} 
                          stroke={ann.color} 
                          strokeWidth={ann.type === 'highlight' ? 24 : 4} 
                          strokeOpacity={ann.type === 'highlight' ? 0.3 : 1}
                          fill="none" 
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )
                  }
                  return (
                    <div key={ann.id} style={{ 
                      position: 'absolute', 
                      left: ann.x, top: ann.y, 
                      width: ann.width, height: ann.height,
                      background: ann.type === 'rect' || ann.type === 'circle' ? ann.color : 'transparent',
                      border: (ann.type === 'rect' || ann.type === 'circle') ? `2px solid ${ann.color}` : 'none',
                      borderRadius: ann.type === 'circle' ? '50%' : 0,
                      color: ann.color,
                      fontSize: ann.height,
                      pointerEvents: 'none'
                    }}>
                      {ann.type === 'text' && ann.content}
                    </div>
                  )
                })}
                
                {isDrawing && currentPath.length > 0 && (mode === 'draw' || mode === 'highlight') && (
                  <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
                    <path 
                      d={'M ' + currentPath.map(p => `${p.x} ${p.y}`).join(' L ')} 
                      stroke={color} 
                      strokeWidth={mode === 'highlight' ? 24 : 4} 
                      strokeOpacity={mode === 'highlight' ? 0.3 : 1}
                      fill="none" 
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
                
                {/* Current Draw Preview */}
                {isDrawing && currentDraw && mode !== 'text' && mode !== 'draw' && mode !== 'highlight' && (
                  <div style={{
                    position: 'absolute',
                    left: currentDraw.x, top: currentDraw.y,
                    width: currentDraw.w, height: currentDraw.h,
                    background: 'transparent',
                    border: `2px solid ${color}`,
                    borderRadius: mode === 'circle' ? '50%' : 0,
                    pointerEvents: 'none'
                  }} />
                )}
              </div>
            </div>
          </div>
          
        </div>
      </div>

      <footer className="toolFooter">
        <div />
        <div className="footerActions">
          <button className="primary" onClick={processAnnotations} disabled={working || annotations.length === 0}>
            {working ? <LoaderCircle className="spin" /> : <Check />}
            {working ? 'Flattening...' : 'Apply to File'}
          </button>
        </div>
      </footer>
    </div>
  )
}
