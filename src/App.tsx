import { useRef, useState } from 'react'
import JSZip from 'jszip'
import { Download, FilePlus2, HelpCircle, LoaderCircle, Scissors, X } from 'lucide-react'
import { toast } from 'sonner'
import { download, splitPdf } from './pdf'
import { forgetPreview } from './PagePreview'
import './adjustments.css'
import { usePdfStore } from './store'
import { Upload } from './components/Upload'
import { Queue } from './components/Queue'
import { Viewer } from './components/Viewer'
import { Editor } from './components/Editor'

export default function App() {
  const { files, activeId, points, results, setStatus, setResults, reset } = usePdfStore()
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
    <main className="empty">
      <header>
        <Brand />
        <button className="iconButton" aria-label="Help"><HelpCircle /></button>
      </header>
      <section className="hero">
        <span className="eyebrow">PRIVATE · OFFLINE · FAST</span>
        <h1>Split PDFs with<br /><em>real control.</em></h1>
        <p>Arrange your breaks visually, preview every output, and download only what you need.</p>
        <Upload />
        <div className="trust">
          <span>Browser-only processing</span>
          <span>Multiple PDFs supported</span>
          <span>No account needed</span>
        </div>
      </section>
    </main>
  )

  return (
    <main className="app">
      <header>
        <Brand />
        <div className="headerActions">
          <span className="privacy">Your files never leave this device</span>
          <button className="iconButton" aria-label="Help"><HelpCircle /></button>
        </div>
      </header>
      <div className="workspace">
        <Queue files={files} activeId={activeId} />
        <Viewer current={current} mainRef={mainRef} />
        <Editor current={current} />
      </div>
      <footer>
        <Upload compact />
        <div className="footerActions">
          <button className="secondary" onClick={startOver}>Start over</button>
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
    </main>
  )
}

function Brand() { 
  return <div className="brand"><span><Scissors /></span>Slice<span className="dot">.</span></div> 
}
