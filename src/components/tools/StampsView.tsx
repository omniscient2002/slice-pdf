import { useState } from 'react'
import { Download, Type, Hash, LoaderCircle, Check } from 'lucide-react'
import { toast } from 'sonner'
import { addWatermark, addPageNumbers } from '../../services/pdfFormat'
import { download } from '../../pdf'
import { usePdfStore } from '../../store'
import { Upload } from '../Upload'

export function StampsView() {
  const { files, activeId, reset, setTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<any>(null)
  
  const current = files.find((file) => file.id === activeId)
  
  const [mode, setMode] = useState<'watermark' | 'numbers'>('watermark')
  const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL')

  async function processStamps() {
    if (!current) return
    if (mode === 'watermark' && !watermarkText) return toast.error('Enter watermark text.')
    
    setWorking(true)
    try {
      const output = mode === 'watermark' 
        ? await addWatermark(current, watermarkText)
        : await addPageNumbers(current)
        
      setResult(output)
      toast.success('Document updated!')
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
          <p>Your PDF has been successfully processed.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32 }}>
            <button className="secondary" onClick={() => setResult(null)}>← Back to Editor</button>
            <button className="secondary" onClick={() => { reset(); setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { reset(); setResult(null) }}>Process Another</button>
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
          <h2>Watermarks & Page Numbers</h2>
          <p>Add a diagonal watermark text or insert page numbers at the bottom of each page.</p>
          <Upload />
        </div>
      </div>
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '40px' }}>
        
        <div style={{ background: 'var(--bg-surface)', padding: 40, borderRadius: 'var(--radius)', border: '1px solid rgba(255,255,255,0.05)', maxWidth: 400, width: '100%', textAlign: 'center' }}>
          
          <div style={{ display: 'flex', background: 'var(--border-subtle)', borderRadius: 'var(--radius)', padding: 4, marginBottom: 30 }}>
            <button 
              style={{ flex: 1, padding: '10px 0', borderRadius: 'var(--radius)', background: mode === 'watermark' ? 'var(--bg-elevated)' : 'transparent', border: mode === 'watermark' ? '1px solid #6366f1' : '1px solid transparent', color: mode === 'watermark' ? 'white' : 'var(--text-secondary)' }}
              onClick={() => setMode('watermark')}
            >
              Watermark
            </button>
            <button 
              style={{ flex: 1, padding: '10px 0', borderRadius: 'var(--radius)', background: mode === 'numbers' ? 'var(--bg-elevated)' : 'transparent', border: mode === 'numbers' ? '1px solid #6366f1' : '1px solid transparent', color: mode === 'numbers' ? 'white' : 'var(--text-secondary)' }}
              onClick={() => setMode('numbers')}
            >
              Page Numbers
            </button>
          </div>

          {mode === 'watermark' ? (
            <>
              <h3 style={{ marginBottom: 12 }}>Enter Watermark Text</h3>
              <input 
                type="text" 
                value={watermarkText}
                onChange={e => setWatermarkText(e.target.value)}
                placeholder="e.g. DRAFT"
                style={{ width: '100%', padding: '12px 16px', borderRadius: 'var(--radius)', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.2)', color: 'white', marginBottom: 24, textAlign: 'center' }}
              />
            </>
          ) : (
            <div style={{ marginBottom: 24 }}>
              <h3 style={{ marginBottom: 12 }}>Insert Page Numbers</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>Page numbers will be added to the bottom center of every page in the format "Page X of Y".</p>
            </div>
          )}

          <button className="primary" style={{ width: '100%', justifyContent: 'center' }} onClick={processStamps} disabled={working}>
            {working ? <LoaderCircle className="spin" /> : (mode === 'watermark' ? <Type /> : <Hash />)}
            {working ? 'Processing...' : (mode === 'watermark' ? 'Add Watermark' : 'Add Page Numbers')}
          </button>
        </div>

      </div>
    </div>
  )
}
