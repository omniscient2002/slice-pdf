import { useRef, useState } from 'react'
import JSZip from 'jszip'
import { Download, FilePlus2, LoaderCircle, Minimize2, X, Settings2 } from 'lucide-react'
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
    <aside className="editor" style={{ display: 'block' }}>
      <div className="panelHeading">
        <span>COMPRESSION LEVEL</span>
      </div>
      
      <div className="splitList" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <label style={{ display: 'flex', gap: '8px', cursor: 'pointer', alignItems: 'center' }}>
          <input 
            type="radio" 
            name="compression" 
            checked={level === 'low'} 
            onChange={() => setLevel('low')} 
          />
          <div>
            <div style={{ fontWeight: 600 }}>Low Compression</div>
            <div style={{ fontSize: '0.85em', color: 'var(--text-secondary)' }}>Highest quality, minimal size reduction. (Lossless cleanup)</div>
          </div>
        </label>

        <label style={{ display: 'flex', gap: '8px', cursor: 'pointer', alignItems: 'center' }}>
          <input 
            type="radio" 
            name="compression" 
            checked={level === 'medium'} 
            onChange={() => setLevel('medium')} 
          />
          <div>
            <div style={{ fontWeight: 600 }}>Medium Compression</div>
            <div style={{ fontSize: '0.85em', color: 'var(--text-secondary)' }}>Good quality, noticeable size reduction. (Rasterized at 1.5x)</div>
          </div>
        </label>

        <label style={{ display: 'flex', gap: '8px', cursor: 'pointer', alignItems: 'center' }}>
          <input 
            type="radio" 
            name="compression" 
            checked={level === 'high'} 
            onChange={() => setLevel('high')} 
          />
          <div>
            <div style={{ fontWeight: 600 }}>High Compression</div>
            <div style={{ fontSize: '0.85em', color: 'var(--text-secondary)' }}>Lower quality, maximum size reduction. (Rasterized at 1.0x)</div>
          </div>
        </label>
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
      toast.success(`${output.length} PDF ${output.length === 1 ? 'file is' : 'files are'} compressed.`)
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
        <Queue files={files} activeId={activeId} />
        <CompressOptions current={current} level={level} setLevel={setLevel} />
        <div style={{ display: 'flex', gap: 12, marginTop: 40, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button className="secondary" onClick={() => startOver()}>Clear files</button>
          <button className="secondary" onClick={() => { startOver(); setTool('dashboard') }}>Back to Home</button>
        </div>
      </div>
      <footer className="toolFooter">
        <div />
        <div className="footerActions">
          <button className="secondary" onClick={downloadAll} disabled={!results.length}>
            <Download /> Download
          </button>
          <button className="primary" onClick={processAll} disabled={working}>
            {working ? <LoaderCircle className="spin" /> : <Minimize2 />}
            {working ? 'Compressing…' : 'Compress PDFs'}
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
                <small>{(result.bytes.length / 1024 / 1024).toFixed(2)} MB</small>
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
