import { useRef, useState } from 'react'
import JSZip from 'jszip'
import { Download, LoaderCircle, Minimize2, Check } from 'lucide-react'
import { toast } from 'sonner'
import { download } from '../../services/fileHelpers'
import { compressPdf, CompressionLevel } from '../../services/pdfCompression'
import { forgetPreview } from '../../PagePreview'
import { usePdfStore } from '../../store'
import { Upload } from '../Upload'
import { Queue } from '../Queue'
import type { PdfFile } from '../../types'

function CompressOptions({ 
  current, 
  level, 
  setLevel 
}: { 
  current: PdfFile | undefined, 
  level: CompressionLevel, 
  setLevel: (l: CompressionLevel) => void 
}) {
  if (!current) return null

  return (
    <aside>
      <div className="panelHeading">
        <span>COMPRESSION LEVEL</span>
      </div>
      
      <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {[
          { id: 'low' as const, title: 'Low Compression', desc: 'Highest quality, minimal size reduction. (Lossless cleanup)' },
          { id: 'medium' as const, title: 'Medium Compression', desc: 'Good quality, noticeable size reduction. (Rasterized at 1.5x)' },
          { id: 'high' as const, title: 'High Compression', desc: 'Lower quality, maximum size reduction. (Rasterized at 1.0x)' }
        ].map(opt => (
          <label 
            key={opt.id}
            style={{ 
              display: 'flex', gap: '16px', cursor: 'pointer', alignItems: 'center',
              padding: '16px', borderRadius: 'var(--radius)',
              background: level === opt.id ? 'var(--bg-elevated)' : 'transparent',
              border: level === opt.id ? '2px solid var(--accent-primary)' : '2px solid var(--border-color)',
              boxShadow: level === opt.id ? '0 4px 16px rgba(0,0,0,0.2)' : 'none',
              transform: level === opt.id ? 'scale(1.02)' : 'scale(1)',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          >
            <div style={{
              width: 20, height: 20, borderRadius: '50%', flexShrink: 0,
              border: level === opt.id ? '6px solid var(--accent-primary)' : '2px solid var(--text-muted)',
              background: 'transparent'
            }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, color: level === opt.id ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{opt.title}</div>
              <div style={{ fontSize: '0.85em', color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.4 }}>{opt.desc}</div>
            </div>
            <input 
              type="radio" 
              name="compression" 
              checked={level === opt.id} 
              onChange={() => setLevel(opt.id)} 
              style={{ display: 'none' }}
            />
          </label>
        ))}
      </div>

      <div className="preview">
        <span>OUTPUT PREVIEW</span>
        <div>
          {current.name.replace(/\.pdf$/i, '')}_compressed.pdf
        </div>
      </div>
    </aside>
  )
}

export function CompressView() {
  const { files, activeId, results, setStatus, setResults, reset, setTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [resultsOpen, setResultsOpen] = useState(true)
  const [level, setLevel] = useState<CompressionLevel>('medium')
  const mainRef = useRef<HTMLElement>(null)

  const current = files.find((file) => file.id === activeId)
  const currentResults = current ? results.filter((result) => result.fileId === current.id) : []

  async function processAll() {
    if (!files.length) return toast.error('Add at least one PDF first.')
    setWorking(true)
    const output = []
    try {
      for (const file of files) {
        setStatus(file.id, 'processing')
        // Only one result per file for compression
        const result = await compressPdf(file, level)
        output.push(...result)
        setStatus(file.id, 'done')
      }
      setResults(output)
      setResultsOpen(true)
    }
    catch (err) {
      console.error(err)
      toast.error('One of the PDFs could not be compressed.')
      files.forEach((file) => setStatus(file.id, 'error'))
    }
    finally { setWorking(false) }
  }

  async function downloadAll() {
    if (!results.length) return toast.message('Compress your PDFs first.')
    if (results.length === 1) {
       return download(results[0].name, results[0].bytes)
    }
    const zip = new JSZip()
    results.forEach((result) => zip.file(result.name, result.bytes))
    download('compressed-pdfs.zip', new Uint8Array(await zip.generateAsync({ type: 'uint8array' })), 'application/zip')
  }

  function startOver() {
    files.forEach((file) => forgetPreview(file.file))
    reset()
  }

  if (results.length > 0) {
    return (
      <div className="toolEmptyState">
        <div className="toolHero">
          <div className="success-icon-container">
            <Check size={32} className="success-tick" />
          </div>
          <h2>Compression Complete!</h2>
          <p>Your PDFs have been successfully compressed.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32, flexWrap: 'wrap' }}>
            <button className="secondary" onClick={() => setResults([])}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResults([]); startOver(); }}>Compress Another</button>
            <button className="primary" onClick={downloadAll}>
              <Download size={18} style={{ marginRight: 8 }} /> Download
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!files.length) return (
    <div className="toolEmptyState">
      <div className="toolHero">
        <h2>Compress PDF</h2>
        <p>Reduce file size while optimizing for maximal PDF quality.</p>
        <Upload />
      </div>
    </div>
  )

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-split-2">
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <Queue files={files} activeId={activeId} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', width: '100%', padding: '40px' }}>
          <div style={{ width: '100%', maxWidth: '400px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
            <CompressOptions current={current} level={level} setLevel={setLevel} />
          </div>
        </div>
      </div>
      <footer className="toolFooter" style={{ justifyContent: 'center' }}>
        <div className="footerActions" style={{ width: '100%', justifyContent: 'center' }}>
          <button className="secondary" onClick={() => { startOver(); setTool('dashboard') }}>Back to Home</button>
          <button className="secondary" onClick={startOver}>Clear files</button>
          <button className="primary" onClick={processAll} disabled={working}>
            {working ? <LoaderCircle className="spin" /> : <Minimize2 />}
            {working ? 'Compressing…' : 'Compress PDFs'}
          </button>
        </div>
      </footer>
    </div>
  )
}
