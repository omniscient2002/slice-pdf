import { useState, useRef } from 'react'
import { Download, PenTool, Eraser, LoaderCircle, Check, FileCheck } from 'lucide-react'
import { toast } from 'sonner'
import { flattenForm, signPdf } from '../../services/pdfForms'
import { download } from '../../pdf'
import { usePdfStore } from '../../store'
import { Upload } from '../Upload'
import { PagePreview } from '../../PagePreview'

export function SignView() {
  const { files, activeId, reset, setTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<any>(null)
  
  const current = files.find((file) => file.id === activeId)
  const [mode, setMode] = useState<'sign' | 'flatten'>('sign')
  
  // Signature pad state
  const sigCanvasRef = useRef<HTMLCanvasElement>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  
  // Placement state
  const [currentPage, setCurrentPage] = useState(1)

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    const ctx = sigCanvasRef.current?.getContext('2d')
    if (!ctx || !sigCanvasRef.current) return
    setIsDrawing(true)
    const rect = sigCanvasRef.current.getBoundingClientRect()
    const x = ('touches' in e) ? e.touches[0].clientX - rect.left : (e as React.MouseEvent).clientX - rect.left
    const y = ('touches' in e) ? e.touches[0].clientY - rect.top : (e as React.MouseEvent).clientY - rect.top
    ctx.beginPath()
    ctx.moveTo(x, y)
  }

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return
    const ctx = sigCanvasRef.current?.getContext('2d')
    if (!ctx || !sigCanvasRef.current) return
    const rect = sigCanvasRef.current.getBoundingClientRect()
    const x = ('touches' in e) ? e.touches[0].clientX - rect.left : (e as React.MouseEvent).clientX - rect.left
    const y = ('touches' in e) ? e.touches[0].clientY - rect.top : (e as React.MouseEvent).clientY - rect.top
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  const stopDrawing = () => {
    setIsDrawing(false)
  }
  
  const clearSignature = () => {
    const canvas = sigCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
  }

  async function processSign() {
    if (!current) return
    setWorking(true)
    try {
      if (mode === 'flatten') {
        const output = await flattenForm(current)
        setResult(output)
        toast.success('Form flattened successfully!')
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
        // Stamp at a default location: bottom right of selected page
        // A more advanced UI would let them drag the signature
        const output = await signPdf(current, sigDataUrl, currentPage - 1, 300, 700, 250, 100)
        setResult(output)
        toast.success('Signature stamped!')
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
      <div className="toolEmptyState">
        <div className="toolHero">
          <div style={{ background: 'var(--success)', color: 'white', width: 64, height: 64, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
            <Check size={32} />
          </div>
          <h2>Document Ready!</h2>
          <p>Your PDF has been processed.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32 }}>
            <button className="secondary" onClick={() => setResult(null)}>← Back to Editor</button>
            <button className="secondary" onClick={() => { reset(); setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { reset(); setResult(null) }}>Start Over</button>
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
          <h2>Sign & Forms</h2>
          <p>Draw your signature to stamp on the PDF, or flatten an interactive form so it can't be edited.</p>
          <Upload />
        </div>
      </div>
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace" style={{ display: 'grid', gridTemplateColumns: '1fr 320px' }}>
        
        <div style={{ display: 'flex', flexDirection: 'column', background: 'var(--bg-base)', overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 24px', background: 'var(--bg-glass)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
            <span className="eyebrow">{current.name}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <button disabled={currentPage <= 1} onClick={() => setCurrentPage(p => p - 1)} className="secondary" style={{ padding: '4px 12px' }}>Prev</button>
              <span>Page {currentPage} of {current.pages}</span>
              <button disabled={currentPage >= current.pages} onClick={() => setCurrentPage(p => p + 1)} className="secondary" style={{ padding: '4px 12px' }}>Next</button>
            </div>
          </div>

          <div style={{ flex: 1, padding: 40, overflowY: 'auto', display: 'grid', placeItems: 'center' }}>
            <div style={{ boxShadow: 'none' }}>
              <PagePreview file={current.file} pageNumber={currentPage} />
            </div>
          </div>
        </div>
        
        <div style={{ background: 'var(--bg-surface)', borderLeft: '1px solid rgba(255,255,255,0.05)', padding: 20, display: 'flex', flexDirection: 'column' }}>
          
          <div style={{ display: 'flex', background: 'var(--border-subtle)', borderRadius: 'var(--radius)', padding: 4, marginBottom: 30 }}>
            <button 
              style={{ flex: 1, padding: '10px 0', borderRadius: 'var(--radius)', background: mode === 'sign' ? 'var(--bg-elevated)' : 'transparent', border: mode === 'sign' ? '1px solid #6366f1' : '1px solid transparent', color: mode === 'sign' ? 'white' : 'var(--text-secondary)' }}
              onClick={() => setMode('sign')}
            >
              Sign
            </button>
            <button 
              style={{ flex: 1, padding: '10px 0', borderRadius: 'var(--radius)', background: mode === 'flatten' ? 'var(--bg-elevated)' : 'transparent', border: mode === 'flatten' ? '1px solid #6366f1' : '1px solid transparent', color: mode === 'flatten' ? 'white' : 'var(--text-secondary)' }}
              onClick={() => setMode('flatten')}
            >
              Flatten
            </button>
          </div>

          {mode === 'sign' ? (
            <div>
              <h3 style={{ margin: '0 0 16px 0', fontSize: 14 }}>Draw your signature</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginBottom: 16 }}>Draw inside the box. It will be stamped at the bottom of the current page.</p>
              
              <div style={{ background: 'white', borderRadius: 'var(--radius)', overflow: 'hidden', border: '2px solid #334155' }}>
                <canvas 
                  width={280}
                  height={150}
                  style={{ display: 'block', touchAction: 'none' }}
                  onMouseDown={startDrawing}
                  onMouseMove={draw}
                  onMouseUp={stopDrawing}
                  onMouseLeave={stopDrawing}
                  onTouchStart={startDrawing}
                  onTouchMove={draw}
                  onTouchEnd={stopDrawing}
                  ref={(canvas) => {
                    if (canvas && !sigCanvasRef.current) {
                      const ctx = canvas.getContext('2d')
                      if (ctx) {
                        ctx.lineWidth = 3
                        ctx.lineCap = 'round'
                        ctx.strokeStyle = '#0f172a'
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
              <h3 style={{ margin: '0 0 16px 0', fontSize: 14 }}>Flatten Form</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginBottom: 16 }}>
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
