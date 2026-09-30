import { useState, useRef , useEffect} from 'react'
import { Download, PenTool, Eraser, LoaderCircle, FileCheck } from 'lucide-react'
import { toast } from 'sonner'
import { flattenForm, signPdf } from '../../services/pdfForms'
import { download } from '../../services/fileHelpers'
import type { ProcessedOutput } from '../../types'
import { usePdfStore } from '../../store'
import { EmptyState } from '../common/EmptyState'
import { SuccessScreen } from '../common/SuccessScreen'
import { SegmentedControl } from '../common/SegmentedControl'
import { PagePreview } from '../../PagePreview'

export function SignView() {
  const files = usePdfStore(s => s.files)
  const activeId = usePdfStore(s => s.activeId)
  const reset = usePdfStore(s => s.reset)
  const continueToken = usePdfStore(s => s.continueToken)
  const setTool = usePdfStore(s => s.setTool)
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<ProcessedOutput | null>(null)
  // A carried-in result replaces whatever this view was showing: the
  // success screen describes the file that was just produced, not the one
  // now in the workspace. Matters most when carrying into this same tool,
  // where the router sees no path change and nothing else would reset.
  useEffect(() => { setResult(null) }, [continueToken])
  
  const current = files.find((file) => file.id === activeId)
  const [mode, setMode] = useState<'sign' | 'flatten'>('sign')
  
  // Signature pad state
  const sigCanvasRef = useRef<HTMLCanvasElement>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  
  // Placement state
  const [currentPage, setCurrentPage] = useState(1)
  const [sigPosPercent, setSigPosPercent] = useState<{x: number, y: number}>({ x: 0.5, y: 0.8 })
  
  // Visual signature
  const [sigData, setSigData] = useState<string | null>(null)

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    if ('touches' in e) e.preventDefault()
    const canvas = sigCanvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!ctx || !canvas) return
    setIsDrawing(true)
    // Re-assert context settings defensively (resize/rotation may reset them)
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--text-primary').trim() || '#000000'
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    const x = ('touches' in e) ? (e.touches[0].clientX - rect.left) * scaleX : ((e as React.MouseEvent).clientX - rect.left) * scaleX
    const y = ('touches' in e) ? (e.touches[0].clientY - rect.top) * scaleY : ((e as React.MouseEvent).clientY - rect.top) * scaleY
    ctx.beginPath()
    ctx.moveTo(x, y)
  }

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return
    if ('touches' in e) e.preventDefault()
    const ctx = sigCanvasRef.current?.getContext('2d')
    if (!ctx || !sigCanvasRef.current) return
    const rect = sigCanvasRef.current.getBoundingClientRect()
    const scaleX = sigCanvasRef.current.width / rect.width
    const scaleY = sigCanvasRef.current.height / rect.height
    const x = ('touches' in e) ? (e.touches[0].clientX - rect.left) * scaleX : ((e as React.MouseEvent).clientX - rect.left) * scaleX
    const y = ('touches' in e) ? (e.touches[0].clientY - rect.top) * scaleY : ((e as React.MouseEvent).clientY - rect.top) * scaleY
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  const stopDrawing = () => {
    setIsDrawing(false)
    if (sigCanvasRef.current) {
      setSigData(sigCanvasRef.current.toDataURL('image/png'))
    }
  }
  
  const clearSignature = () => {
    const canvas = sigCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setSigData(null)
  }

  async function processSign() {
    if (!current) return
    setWorking(true)
    try {
      if (mode === 'flatten') {
        const output = await flattenForm(current)
        setResult(output)
      } else {
        const canvas = sigCanvasRef.current
        if (!canvas) throw new Error('No signature pad')
        
        // Check if empty
        const blank = document.createElement('canvas')
        blank.width = canvas.width
        blank.height = canvas.height
        if (canvas.toDataURL() === blank.toDataURL()) {
          toast.error('Please draw a signature first.')
          setWorking(false)
          return
        }
        
        const sigDataUrl = canvas.toDataURL('image/png')
        // Stamp at chosen location, preserving the signature's natural aspect ratio
        const maxStampWidth = 150
        const aspect = canvas.height / canvas.width
        const stampWidth = maxStampWidth
        const stampHeight = maxStampWidth * aspect
        const output = await signPdf(current, sigDataUrl, currentPage - 1, sigPosPercent.x, sigPosPercent.y, stampWidth, stampHeight)
        setResult(output)
      }
    } catch (e: any) {
      console.error(e)
      toast.error('Failed to process document.')
    } finally {
      setWorking(false)
    }
  }

  if (result) {
    return (
      <SuccessScreen
        outputs={result ? [result] : []}
        title="Document Ready!"
        description={`Your PDF has been successfully ${mode === 'flatten' ? 'flattened' : 'signed'}.`}
        actions={
          <>
            <button className="secondary" onClick={() => setResult(null)}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResult(null); reset() }}>Process Another</button>
            <button className="primary" onClick={() => download(result.name, result.bytes, result.type)}>
              <Download size={18} style={{ marginRight: 8 }} /> Download PDF
            </button>
          </>
        }
      />
    )
  }

  if (!current) {
    return (
      <EmptyState 
        title="Sign & Forms"
        description="Draw your signature to stamp on the PDF, or flatten an interactive form so it can't be edited."
      />
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-sidebar">
        
        <div className="edit-canvas-area">
          <div className="edit-canvas-header">
            <span className="eyebrow">{current.name}</span>
            <div className="edit-canvas-nav">
              <button disabled={currentPage <= 1} onClick={() => setCurrentPage(p => p - 1)} className="secondary" style={{ padding: '4px 12px' }}>Prev</button>
              <span>Page {currentPage} of {current.pages}</span>
              <button disabled={currentPage >= current.pages} onClick={() => setCurrentPage(p => p + 1)} className="secondary" style={{ padding: '4px 12px' }}>Next</button>
            </div>
          </div>

          <div className="edit-canvas-container">
            <div style={{ boxShadow: 'none', position: 'relative' }}>
              <PagePreview 
                file={current.file} 
                pageNumber={currentPage} 
                onClick={(e) => {
                  if (mode !== 'sign') return
                  const rect = e.currentTarget.getBoundingClientRect()
                  const x = (e.clientX - rect.left) / rect.width
                  const y = (e.clientY - rect.top) / rect.height
                  setSigPosPercent({ x, y })
                }}
              />
              {mode === 'sign' && sigData && (
                <div 
                  style={{
                    position: 'absolute',
                    left: `${sigPosPercent.x * 100}%`,
                    top: `${sigPosPercent.y * 100}%`,
                    transform: 'translate(-50%, -50%)',
                    width: '30%',
                    pointerEvents: 'none',
                    border: '1px dashed var(--color-accent)'
                  }}
                >
                  <img src={sigData} alt="Signature Preview" style={{ width: '100%', display: 'block' }} />
                </div>
              )}
            </div>
          </div>
        </div>
        
        <div className="tool-sidebar">
          
          <div style={{ marginBottom: 30 }}>
            <SegmentedControl 
              options={[
                { id: 'sign', label: 'Sign' },
                { id: 'flatten', label: 'Flatten' }
              ]}
              value={mode}
              onChange={setMode as any}
            />
          </div>

          {mode === 'sign' ? (
            <div>
              <h3 className="edit-toolbar-title">Draw your signature</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--font-sm)', marginBottom: 'var(--space-4)' }}>
                Draw inside the box. Click anywhere on the PDF preview to place it.
              </p>
              
              <div className="signature-canvas-container">
                <canvas
                  width={280}
                  height={150}
                  style={{ display: 'block', touchAction: 'none', width: '100%', height: 'auto' }}
                  onMouseDown={startDrawing}
                  onMouseMove={draw}
                  onMouseUp={stopDrawing}
                  onMouseLeave={stopDrawing}
                  onTouchStart={startDrawing}
                  onTouchMove={draw}
                  onTouchEnd={stopDrawing}
                  ref={(canvas) => {
                    if (canvas) {
                      const ctx = canvas.getContext('2d')
                      if (ctx) {
                        ctx.lineWidth = 3
                        ctx.lineCap = 'round'
                        ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--text-primary').trim() || '#000000'
                      }
                    }
                    (sigCanvasRef as any).current = canvas
                  }}
                />
              </div>
              <button className="secondary" onClick={clearSignature} style={{ width: '100%', marginTop: 12, justifyContent: 'center' }}>
                <Eraser size={16} style={{ marginRight: 8 }} /> Clear Signature
              </button>
            </div>
          ) : (
            <div>
              <h3 className="edit-toolbar-title">Flatten Form</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--font-sm)', marginBottom: 'var(--space-4)' }}>
                If this document contains an interactive form, flattening will bake the filled fields directly into the document so they can no longer be edited.
              </p>
            </div>
          )}

          <div style={{ marginTop: 'auto', paddingTop: 20 }}>
            <button className="primary" style={{ width: '100%', justifyContent: 'center' }} onClick={processSign} disabled={working}>
              {working ? <LoaderCircle className="spin" /> : (mode === 'sign' ? <PenTool /> : <FileCheck />)}
              {working ? 'Processing...' : (mode === 'sign' ? 'Stamp Signature' : 'Flatten Form')}
            </button>
          </div>
          
        </div>

      </div>
    </div>
  )
}
