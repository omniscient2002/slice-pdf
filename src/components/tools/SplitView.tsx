import { useRef, useState } from 'react'
import JSZip from 'jszip'
import { Download, FilePlus2, LoaderCircle, Scissors, X } from 'lucide-react'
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
      toast.success(`${output.length} PDF ${output.length === 1 ? 'file is' : 'files are'} ready.`)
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
        <Queue files={files} activeId={activeId} />
        <div className="split-content-area">
          <Viewer current={current} mainRef={mainRef} />
          <Editor current={current} />
          <div style={{ display: 'flex', gap: 12, marginTop: 40, flexWrap: 'wrap' }}>
            <button className="secondary" onClick={startOver}>Clear files</button>
            <button className="secondary" onClick={() => { startOver(); setTool('dashboard') }}>Back to Home</button>
          </div>
        </div>
      </div>
      <footer className="toolFooter">
        <div />
        <div className="footerActions">
          <button className="secondary" onClick={downloadAll} disabled={!results.length}>
            <Download /> ZIP
          </button>
          <button className="primary" onClick={processAll} disabled={working}>
            {working ? <LoaderCircle className="spin" /> : <Scissors />}
            {working ? 'Splitting…' : 'Split all PDFs'}
          </button>
        </div>
      </footer>

      {current && resultsOpen && currentResults.length > 0 && (
        <section className="results">
          <div className="resultsHeader">
            <div>
              <span className="eyebrow">READY TO DOWNLOAD</span>
              <h2>{currentResults.length} outputs for {current.name}</h2>
            </div>
            <button className="closeResults" onClick={() => setResultsOpen(false)} aria-label="Close downloads">
              <X />
            </button>
          </div>
          {currentResults.map((result) => (
            <button key={result.id} onClick={() => download(result.name, result.bytes)}>
              <FilePlus2 />
              <span>
                {result.name}
                <small>Pages {result.start}–{result.end}</small>
              </span>
              <Download />
            </button>
          ))}
        </section>
      )}
      {current && !resultsOpen && currentResults.length > 0 && (
        <button className="downloadsTab" onClick={() => setResultsOpen(true)}>
          <Download /> Downloads ({currentResults.length})
        </button>
      )}
    </div>
  )
}
