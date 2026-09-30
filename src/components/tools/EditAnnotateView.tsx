import { useState, useRef, useEffect, useCallback } from 'react'
import { Download, Type, Square, Circle, PenTool, Highlighter, Check, X, Undo2, Redo2 } from 'lucide-react'
import { toast } from 'sonner'
import { applyAnnotations } from '../../services/pdfEdit'
import { download, readPdf } from '../../services/fileHelpers'
import { usePdfStore } from '../../store'
import { EmptyState } from '../common/EmptyState'
import { SuccessScreen } from '../common/SuccessScreen'
import { ToolFooter } from '../common/ToolFooter'
import { Queue } from '../Queue'
import { PagePreview } from '../../PagePreview'
import type { ProcessedOutput, AnnotationItem } from '../../types'

type ToolMode = 'none' | 'text' | 'rect' | 'circle' | 'highlight' | 'draw'

export function EditAnnotateView() {
  const files = usePdfStore(s => s.files)
  const activeId = usePdfStore(s => s.activeId)
  const reset = usePdfStore(s => s.reset)
  const continueToken = usePdfStore(s => s.continueToken)
  const setTool = usePdfStore(s => s.setTool)
  const updateFile = usePdfStore(s => s.updateFile)
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<ProcessedOutput | null>(null)
  // A carried-in result replaces whatever this view was showing: the
  // success screen describes the file that was just produced, not the one
  // now in the workspace. Matters most when carrying into this same tool,
  // where the router sees no path change and nothing else would reset.
  useEffect(() => { setResult(null) }, [continueToken])
  
  const current = files.find((file) => file.id === activeId)
  
  const [currentPage, setCurrentPage] = useState(1)
  const [mode, setMode] = useState<ToolMode>('none')
  const [annotations, setAnnotations] = useState<AnnotationItem[]>([])
  
  const [history, setHistory] = useState<AnnotationItem[][]>([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const annotationsRef = useRef(annotations)
  const historyIndexRef = useRef(historyIndex)
  
  const annotationsEqual = (a: AnnotationItem[], b: AnnotationItem[]) => {
    if (a.length !== b.length) return false
    return a.every((ann, i) => ann.id === b[i].id)
  }

  const setAnnotationsWithHistory = useCallback((action: AnnotationItem[] | ((prev: AnnotationItem[]) => AnnotationItem[])) => {
    const prev = annotationsRef.current
    const next = typeof action === 'function' ? action(prev) : action
    if (annotationsEqual(prev, next)) return

    annotationsRef.current = next
    const oldIndex = historyIndexRef.current
    historyIndexRef.current = oldIndex + 1
    setAnnotations(next)
    setHistory(h => [...h.slice(0, oldIndex + 1), prev])
    setHistoryIndex(oldIndex + 1)
  }, [])

  const handleUndo = useCallback(() => {
    if (historyIndex >= 0) {
      const target = history[historyIndex]
      annotationsRef.current = target
      historyIndexRef.current = historyIndex - 1
      setAnnotations(target)
      setHistoryIndex(i => i - 1)
    }
  }, [history, historyIndex])

  const handleRedo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      const nextIndex = historyIndex + 1
      const target = history[nextIndex]
      annotationsRef.current = target
      historyIndexRef.current = nextIndex
      setAnnotations(target)
      setHistoryIndex(nextIndex)
    }
  }, [history, historyIndex])
  
  const [color, setColor] = useState('#ef4444')
  const [pageSize, setPageSize] = useState<{width: number, height: number} | null>(null)

  // Load PDF page size so annotations can be scaled from CSS pixels to PDF points
  useEffect(() => {
    if (!current) return
    const file = current.file
    let cancelled = false
    async function loadSize() {
      try {
        const { PDFDocument } = await import('pdf-lib')
        const pdf = await PDFDocument.load(await file.arrayBuffer())
        if (cancelled) return
        const page = pdf.getPages()[currentPage - 1]
        if (!page) return
        setPageSize(page.getSize())
      } catch (e) {
        console.error('Failed to load page size', e)
      }
    }
    loadSize()
    return () => { cancelled = true }
  }, [current, currentPage])

  const getScale = useCallback(() => {
    if (!pageSize || !overlayRef.current) return 1
    const overlayWidth = overlayRef.current.clientWidth
    if (!overlayWidth) return 1
    return pageSize.width / overlayWidth
  }, [pageSize])

  // Interactive overlay state
  const overlayRef = useRef<HTMLDivElement>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [currentDraw, setCurrentDraw] = useState<{x: number, y: number, w: number, h: number} | null>(null)
  const [currentPath, setCurrentPath] = useState<{x: number, y: number}[]>([])
  const [textInput, setTextInput] = useState<{x: number, y: number} | null>(null)
  // Guards the inline text field: true only while it is open and awaiting input,
  // so an immediate focus-steal blur cannot close it and Enter+blur cannot
  // commit the same text twice.
  const textActiveRef = useRef(false)

  const processAnnotationsRef = useRef(processAnnotations)
  processAnnotationsRef.current = processAnnotations

  const handlePointerDown = (e: React.PointerEvent) => {
    if (mode === 'none') return
    const rect = overlayRef.current?.getBoundingClientRect()
    if (!rect) return
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top

    if (mode === 'text') {
      if (textInput) return // Already typing; a click elsewhere commits via blur
      // Stop the pointerdown default from moving focus back to the page, which
      // would immediately blur (and close) the input we are about to mount.
      e.preventDefault()
      textActiveRef.current = true
      setTextInput({ x, y: y - 16 })
      return
    }

    // Capture pointer so strokes continue even if the pointer leaves the overlay
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)

    if (mode === 'draw' || mode === 'highlight') {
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

  const handlePointerUp = (e?: React.PointerEvent) => {
    if (!isDrawing) return
    setIsDrawing(false)
    if (e) {
      ;(e.target as HTMLElement).releasePointerCapture?.(e.pointerId)
    }

    const scale = getScale()
    if (mode === 'draw' || mode === 'highlight') {
      if (currentPath.length > 2) {
        const pathData = 'M ' + currentPath.map(p => `${p.x} ${p.y}`).join(' L ')
        setAnnotationsWithHistory(prev => [...prev, {
          id: crypto.randomUUID(),
          pageIndex: currentPage,
          type: mode,
          x: 0, y: 0, width: 0, height: 0,
          content: pathData,
          color,
          scale
        }])
      }
      setCurrentPath([])
    } else if (currentDraw) {
      if (currentDraw.w > 5 && currentDraw.h > 5) {
        setAnnotationsWithHistory(prev => [...prev, {
          id: crypto.randomUUID(),
          pageIndex: currentPage,
          type: mode as any,
          x: currentDraw.x,
          y: currentDraw.y,
          width: currentDraw.w,
          height: currentDraw.h,
          color,
          scale
        }])
      }
      setCurrentDraw(null)
    }
    // Keep the selected tool active so multiple strokes can be drawn without re-tapping
  }

  const handleTextComplete = (text: string) => {
    if (!textActiveRef.current) return // Ignore the focus-steal blur / duplicate commit
    textActiveRef.current = false
    if (textInput && text.trim()) {
      setAnnotationsWithHistory(prev => [...prev, {
        id: crypto.randomUUID(),
        pageIndex: currentPage,
        type: 'text',
        x: textInput.x,
        y: textInput.y,
        content: text.trim(),
        color,
        height: 16,
        scale: getScale()
      }])
    }
    setTextInput(null)
    setMode('none')
  }

  const cancelText = () => {
    textActiveRef.current = false
    setTextInput(null)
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
        bytes: output.bytes,
        size: output.bytes.length,
        pages: await readPdf(new File([output.bytes as any], output.name, { type: output.type }))
      }
      
      updateFile(current.id, newPdfFile)
      setResult(output)
      setAnnotations([])
    } catch (e) {
      console.error(e)
      toast.error('Failed to apply annotations.')
    } finally {
      setWorking(false)
    }
  }

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+Z or Cmd+Z for undo; Ctrl+Shift+Z / Ctrl+Y for redo
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) {
          handleRedo()
        } else {
          handleUndo()
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        handleRedo()
      }
      // Ctrl+S or Cmd+S for download
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (result) {
          download(result.name, result.bytes, result.type)
        } else {
          processAnnotationsRef.current()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleUndo, handleRedo, result])

  if (result) {
    return (
      <SuccessScreen
        outputs={result ? [result] : []}
        title="Document Ready!"
        description="Your annotations have been flattened into the PDF."
        actions={
          <>
            <button className="secondary" onClick={() => { setResult(null); reset() }}>Annotate Another</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="primary" onClick={() => download(result.name, result.bytes, result.type)}>
              <Download size={18} /> Download PDF
            </button>
          </>
        }
      />
    )
  }

  if (!current) {
    return (
      <EmptyState 
        title="Edit & Annotate"
        description="Add text, shapes, highlights, and draw directly on your PDF."
      />
    )
  }

  const pageAnnotations = annotations.filter(a => a.pageIndex === currentPage)

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-edit">
        
        <Queue files={files} activeId={activeId} />
        
        {/* Toolbar */}
        <div className="edit-toolbar">
          <div className="edit-toolbar-section">
            <h3 className="edit-toolbar-title">Tools</h3>
            <div className="edit-tool-list">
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
          </div>

          <div className="edit-toolbar-section">
            <h3 className="edit-toolbar-title">Color</h3>
            <div className="color-picker">
              {['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#000000', '#ffffff'].map(c => (
                <button 
                  key={c}
                  onClick={() => setColor(c)}
                  className="color-swatch"
                  style={{ 
                    background: c, 
                    border: color === c ? '2px solid var(--text-primary)' : '1px solid var(--border-subtle)',
                  }}
                  aria-label={`Select color ${c}`}
                />
              ))}
            </div>
          </div>
          
          <div className="edit-toolbar-section">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-2)' }}>
              <h3 className="edit-toolbar-title" style={{ margin: 0 }}>Annotations ({annotations.length})</h3>
              <div style={{ display: 'flex', gap: 'var(--space-1)' }}>
                <button
                  className="iconButton"
                  onClick={handleUndo}
                  disabled={historyIndex < 0}
                  aria-label="Undo last annotation"
                  title="Undo (Ctrl+Z)"
                >
                  <Undo2 size={16} />
                </button>
                <button
                  className="iconButton"
                  onClick={handleRedo}
                  disabled={historyIndex >= history.length - 1}
                  aria-label="Redo last annotation"
                  title="Redo (Ctrl+Shift+Z)"
                >
                  <Redo2 size={16} />
                </button>
              </div>
            </div>
            <div className="annotation-list">
              {annotations.map(ann => (
                <div key={ann.id} className="annotation-item">
                  <span>{ann.type} (Pg {ann.pageIndex})</span>
                  <button className="annotation-remove" onClick={() => setAnnotationsWithHistory(prev => prev.filter(a => a.id !== ann.id))} aria-label="Delete annotation"><X size={16} /></button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Canvas Area */}
        <div className="edit-canvas-area">
          <div className="edit-canvas-header">
            <span className="eyebrow clamp-1" style={{ flex: 1 }}>{current.name}</span>
            <div className="edit-canvas-nav">
              <button disabled={currentPage <= 1} onClick={() => setCurrentPage(p => p - 1)} className="secondary" style={{ padding: '4px 12px' }}>Prev</button>
              <span>Page {currentPage} of {current.pages}</span>
              <button disabled={currentPage >= current.pages} onClick={() => setCurrentPage(p => p + 1)} className="secondary" style={{ padding: '4px 12px' }}>Next</button>
            </div>
          </div>

          <div className="edit-canvas-container">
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
                className="edit-overlay"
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
                      borderRadius: ann.type === 'circle' ? 'var(--radius-full)' : 0,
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
                
                {/* Inline Text Input */}
                {textInput && (
                  <input
                    type="text"
                    autoFocus
                    onPointerDown={(e) => e.stopPropagation()}
                    onBlur={(e) => handleTextComplete(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleTextComplete(e.currentTarget.value)
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        cancelText()
                      }
                    }}
                    style={{
                      position: 'absolute',
                      left: textInput.x,
                      top: textInput.y,
                      color: color,
                      fontSize: '16px',
                      background: 'transparent',
                      border: `1px dashed ${color}`,
                      outline: 'none',
                      minWidth: 'min(200px, 70vw)',
                      maxWidth: '90%'
                    }}
                  />
                )}
                
                {/* Current Draw Preview */}
                {isDrawing && currentDraw && mode !== 'text' && mode !== 'draw' && mode !== 'highlight' && (
                  <div style={{
                    position: 'absolute',
                    left: currentDraw.x, top: currentDraw.y,
                    width: currentDraw.w, height: currentDraw.h,
                    background: 'transparent',
                    border: `2px solid ${color}`,
                    borderRadius: mode === 'circle' ? 'var(--radius-full)' : 0,
                    pointerEvents: 'none'
                  }} />
                )}
              </div>
            </div>
          </div>
          
        </div>
      </div>

      <ToolFooter
        onClear={() => {
          reset();
          setAnnotations([]);
          setHistory([]);
          setHistoryIndex(-1);
          annotationsRef.current = [];
          historyIndexRef.current = -1;
        }}
        onProcess={processAnnotations}
        isProcessing={working}
        processLabel="Apply to File"
        processIcon={<Check size={18} />}
        processDisabled={annotations.length === 0}
      />
    </div>
  )
}
