import { useRef, useState } from 'react'
import JSZip from 'jszip'
import { Download, FilePlus2, LoaderCircle, Wrench, X, Check } from 'lucide-react'
import { toast } from 'sonner'
import { download } from '../../services/fileHelpers'
import { repairPdf } from '../../services/pdfRepair'
import { forgetPreview } from '../../PagePreview'
import { usePdfStore } from '../../store'
import { Upload } from '../Upload'
import { Queue } from '../Queue'

export function RepairView() {
  const { files, activeId, results, setStatus, setResults, reset, setTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [resultsOpen, setResultsOpen] = useState(true)

  const current = files.find((file) => file.id === activeId)
  const currentResults = current ? results.filter((result) => result.fileId === current.id) : []

  async function processAll() {
    if (!files.length) return toast.error('Add at least one PDF first.')
    setWorking(true)
    const output = []
    try {
      for (const file of files) {
        setStatus(file.id, 'processing')
        const result = await repairPdf(file)
        output.push(...result)
        setStatus(file.id, 'done')
      }
      setResults(output)
      setResultsOpen(true)
    }
    catch (err) {
      console.error(err)
      toast.error('One of the PDFs could not be repaired. It may be too corrupted.')
      files.forEach((file) => setStatus(file.id, 'error'))
    }
    finally { setWorking(false) }
  }

  async function downloadAll() {
    if (!results.length) return toast.message('Repair your PDFs first.')
    if (results.length === 1) {
       return download(results[0].name, results[0].bytes)
    }
    const zip = new JSZip()
    results.forEach((result) => zip.file(result.name, result.bytes))
    download('repaired-pdfs.zip', new Uint8Array(await zip.generateAsync({ type: 'uint8array' })), 'application/zip')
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
          <h2>Repair Complete!</h2>
          <p>Your PDFs have been successfully repaired.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32, flexWrap: 'wrap' }}>
            <button className="secondary" onClick={() => setResults([])}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResults([]); startOver(); }}>Repair Another</button>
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
        <h2>Repair PDF</h2>
        <p>Repair broken, corrupted, or damaged PDFs by recovering data from them.</p>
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
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', width: '100%', padding: '40px', flexDirection: 'column' }}>
          {current && (
            <div style={{ textAlign: 'center' }}>
              <span className="eyebrow" style={{ display: 'block', marginBottom: 16 }}>SELECTED DOCUMENT</span>
              <h2 className="clamp-2" style={{ maxWidth: 400, wordBreak: 'break-word', margin: '0 auto' }}>{current.name}</h2>
              <p style={{ marginTop: 16, color: 'var(--text-secondary)' }}>Click Repair to recover data from this file.</p>
            </div>
          )}
        </div>
      </div>
      <footer className="toolFooter" style={{ justifyContent: 'center' }}>
        <Upload compact />
        <div className="footerActions" style={{ width: '100%', justifyContent: 'center' }}>
          <button className="secondary" onClick={() => { startOver(); setTool('dashboard') }}>Back to Home</button>
          <button className="secondary" onClick={startOver}>Clear files</button>
          <button className="primary" onClick={processAll} disabled={working}>
            {working ? <LoaderCircle className="spin" /> : <Wrench />}
            {working ? 'Repairing…' : 'Repair PDFs'}
          </button>
        </div>
      </footer>
    </div>
  )
}
