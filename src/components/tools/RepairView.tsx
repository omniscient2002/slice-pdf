import { useRef, useState } from 'react'
import JSZip from 'jszip'
import { Download, FilePlus2, LoaderCircle, Wrench, X } from 'lucide-react'
import { toast } from 'sonner'
import { download } from '../../pdf'
import { repairPdf } from '../../utils/pdfRepair'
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
      toast.success(`${output.length} PDF ${output.length === 1 ? 'file is' : 'files are'} repaired.`)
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
      <div className="workspace" style={{ gridTemplateColumns: '1fr' }}>
        <Queue files={files} activeId={activeId} />
      </div>
      <footer className="toolFooter">
        <Upload compact />
        <div className="footerActions">
          <button className="secondary" onClick={() => { startOver(); setTool('dashboard') }}>Back to Home</button>
          <button className="secondary" onClick={startOver}>Clear files</button>
          <button className="secondary" onClick={downloadAll} disabled={!results.length}>
            <Download /> Download
          </button>
          <button className="primary" onClick={processAll} disabled={working}>
            {working ? <LoaderCircle className="spin" /> : <Wrench />}
            {working ? 'Repairing…' : 'Repair PDFs'}
          </button>
        </div>
      </footer>

      {current && resultsOpen && currentResults.length > 0 && (
        <section className="results">
          <div className="resultsHeader">
            <div>
              <span className="eyebrow">READY TO DOWNLOAD</span>
              <h2>Output for {current.name}</h2>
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
