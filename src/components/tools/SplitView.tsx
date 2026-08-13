import { useRef, useState } from 'react'
import JSZip from 'jszip'
import { Download, FilePlus2, LoaderCircle, Scissors, X, Check } from 'lucide-react'
import { toast } from 'sonner'
import { download } from '../../services/fileHelpers'
import { splitPdf } from '../../services/pdfCore'
import { forgetPreview } from '../../PagePreview'
import { usePdfStore } from '../../store'
import { Upload } from '../Upload'
import { Queue } from '../Queue'
import { Viewer } from '../Viewer'
import { Editor } from '../Editor'

export function SplitView() {
  const { files, activeId, points, results, setStatus, setResults, reset, setTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [resultsOpen, setResultsOpen] = useState(true)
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
        output.push(...await splitPdf(file, points[file.id] ?? []))
        setStatus(file.id, 'done')
      }
      setResults(output)
      setResultsOpen(true)
    }
    catch {
      toast.error('One of the PDFs could not be split.')
      files.forEach((file) => setStatus(file.id, 'error'))
    }
    finally { setWorking(false) }
  }

  async function downloadAll() {
    if (!results.length) return toast.message('Split your PDFs first.')
    const zip = new JSZip()
    results.forEach((result) => zip.file(result.name, result.bytes))
    download('split-pdfs.zip', new Uint8Array(await zip.generateAsync({ type: 'uint8array' })), 'application/zip')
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
          <h2>Split Complete!</h2>
          <p>Your PDFs have been successfully split into {results.length} files.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32, flexWrap: 'wrap' }}>
            <button className="secondary" onClick={() => setResults([])}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResults([]); startOver(); }}>Split Another</button>
            <button className="primary" onClick={downloadAll}>
              <Download size={18} style={{ marginRight: 8 }} /> Download ZIP
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!files.length) return (
    <div className="toolEmptyState">
      <div className="toolHero">
        <h2>Split PDF</h2>
        <p>Separate one page or a whole set for easy conversion into independent PDF files.</p>
        <Upload />
      </div>
    </div>
  )

  return (
    <div className="toolWorkspace workspace-split-container">
      <div className="workspace workspace-split">
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <Queue files={files} activeId={activeId} />
          <div style={{ display: 'flex', gap: 12, marginTop: 40, flexWrap: 'wrap', padding: '0 24px' }}>
            <button className="secondary" onClick={startOver}>Clear files</button>
            <button className="secondary" onClick={() => { startOver(); setTool('dashboard') }}>Back to Home</button>
          </div>
        </div>
        <div className="split-content-area">
          <Viewer current={current} mainRef={mainRef} />
          <Editor current={current} />
        </div>
      </div>
      <footer className="toolFooter" style={{ justifyContent: 'center' }}>
        <div className="footerActions" style={{ width: '100%', justifyContent: 'center' }}>
          <button className="secondary" onClick={downloadAll} disabled={!results.length}>
            <Download /> ZIP
          </button>
          <button className="primary" onClick={processAll} disabled={working}>
            {working ? <LoaderCircle className="spin" /> : <Scissors />}
            {working ? 'Splitting…' : 'Split all PDFs'}
          </button>
        </div>
      </footer>
    </div>
  )
}
