import { useRef, useState } from 'react'
import JSZip from 'jszip'
import { Download, FilePlus2, LoaderCircle, Crop, X, Check } from 'lucide-react'
import { toast } from 'sonner'
import { download } from '../../services/fileHelpers'
import { cropPdf, CropOptions } from '../../services/pdfCrop'
import { forgetPreview } from '../../PagePreview'
import { usePdfStore } from '../../store'
import { Upload } from '../Upload'
import { Queue } from '../Queue'
import { CropViewer } from './CropViewer'
import type { PdfFile } from '../../types'



export function CropView() {
  const { files, activeId, results, setStatus, setResults, reset, setTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [resultsOpen, setResultsOpen] = useState(true)
  const [options, setOptions] = useState<CropOptions>({ topPercent: 0, bottomPercent: 0, leftPercent: 0, rightPercent: 0 })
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
        const result = await cropPdf(file, options)
        output.push(...result)
        setStatus(file.id, 'done')
      }
      setResults(output)
      setResultsOpen(true)
    }
    catch (err) {
      console.error(err)
      toast.error('One of the PDFs could not be cropped.')
      files.forEach((file) => setStatus(file.id, 'error'))
    }
    finally { setWorking(false) }
  }

  async function downloadAll() {
    if (!results.length) return toast.message('Crop your PDFs first.')
    if (results.length === 1) {
       return download(results[0].name, results[0].bytes)
    }
    const zip = new JSZip()
    results.forEach((result) => zip.file(result.name, result.bytes))
    download('cropped-pdfs.zip', new Uint8Array(await zip.generateAsync({ type: 'uint8array' })), 'application/zip')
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
          <h2>Crop Complete!</h2>
          <p>Your PDFs have been successfully cropped.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32, flexWrap: 'wrap' }}>
            <button className="secondary" onClick={() => setResults([])}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResults([]); startOver(); }}>Crop Another</button>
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
        <h2>Crop PDF</h2>
        <p>Trim PDF margins, change page size and set up N-up document layouts.</p>
        <Upload />
      </div>
    </div>
  )

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-sidebar-left">
        <Queue files={files} activeId={activeId} />
        <CropViewer current={current} mainRef={mainRef} options={options} setOptions={setOptions} />
      </div>
      <footer className="toolFooter" style={{ justifyContent: 'center' }}>
        <Upload compact />
        <div className="footerActions" style={{ width: '100%', justifyContent: 'center' }}>
          <button className="secondary" onClick={() => { startOver(); setTool('dashboard') }}>Back to Home</button>
          <button className="secondary" onClick={startOver}>Clear files</button>
          <button className="primary" onClick={processAll} disabled={working}>
            {working ? <LoaderCircle className="spin" /> : <Crop />}
            {working ? 'Cropping…' : 'Crop PDFs'}
          </button>
        </div>
      </footer>
    </div>
  )
}
