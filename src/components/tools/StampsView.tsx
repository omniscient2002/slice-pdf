import { useState , useEffect} from 'react'
import { Download, Type, Hash, LoaderCircle, Check, AlertTriangle } from 'lucide-react'
import { toast } from 'sonner'
import { addWatermark, addPageNumbers } from '../../services/pdfFormat'
import { hasUnsupportedGlyphs } from '../../services/pdfText'
import { download } from '../../services/fileHelpers'
import type { ProcessedOutput } from '../../types'
import { usePdfStore } from '../../store'
import { EmptyState } from '../common/EmptyState'
import { SuccessScreen } from '../common/SuccessScreen'
import { SegmentedControl } from '../common/SegmentedControl'

export function StampsView() {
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
        description="Your PDF has been successfully processed."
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
        title="Watermarks & Page Numbers"
        description="Add a diagonal watermark text or insert page numbers at the bottom of each page."
      />
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-center">
        
        <div className="card" style={{ maxWidth: 400, width: '100%', textAlign: 'center', margin: '0 auto' }}>
          
          <div style={{ marginBottom: 30 }}>
            <SegmentedControl 
              options={[
                { id: 'watermark', label: 'Watermark' },
                { id: 'numbers', label: 'Page Numbers' }
              ]}
              value={mode}
              onChange={setMode as any}
            />
          </div>

          {mode === 'watermark' ? (
            <>
              <h3 style={{ marginBottom: 12 }}>Enter Watermark Text</h3>
              <input 
                type="text" 
                value={watermarkText}
                onChange={e => setWatermarkText(e.target.value)}
                placeholder="e.g. DRAFT"
                className="input"
                style={{ width: '100%', marginBottom: 'var(--space-6)', textAlign: 'center' }}
              />
              {/* The built-in PDF standard fonts only cover WinAnsi (CP-1252).
                  Unsupported characters are silently replaced with spaces, which
                  produces a watermark with blank gaps. Warn before that happens. */}
              {hasUnsupportedGlyphs(watermarkText) && (
                <div className="glyphWarning" role="alert" style={{ marginBottom: 'var(--space-6)' }}>
                  <AlertTriangle size={16} aria-hidden="true" />
                  <span>
                    Some characters in this text cannot be drawn with the standard PDF font and
                    will be left blank. Latin text works; scripts such as Chinese, Japanese,
                    Korean, Arabic, Devanagari and emoji do not.
                  </span>
                </div>
              )}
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
