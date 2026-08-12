import { useEffect, useRef, useState } from 'react'
import JSZip from 'jszip'
import { Download, FilePlus2, LoaderCircle, Settings, X } from 'lucide-react'
import { toast } from 'sonner'
import { download } from '../../pdf'
import { getPdfMetadata, setPdfMetadata, PdfMetadata } from '../../utils/pdfMeta'
import { forgetPreview } from '../../PagePreview'
import { usePdfStore } from '../../store'
import { Upload } from '../Upload'
import { Queue } from '../Queue'
import type { PdfFile } from '../../types'

function MetaSettings({ 
  current, 
  meta, 
  setMeta 
}: { 
  current: PdfFile | undefined, 
  meta: PdfMetadata, 
  setMeta: (opt: PdfMetadata) => void 
}) {
  if (!current) return null

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setMeta({ ...meta, [e.target.name]: e.target.value })
  }

  return (
    <aside className="editor" style={{ width: '320px', overflowY: 'auto' }}>
      <div className="panelHeading">
        <span>EDIT METADATA</span>
      </div>
      
      <div className="splitList" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontSize: '0.85em', fontWeight: 600 }}>Title</span>
          <input type="text" name="title" value={meta.title} onChange={handleChange} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontSize: '0.85em', fontWeight: 600 }}>Author</span>
          <input type="text" name="author" value={meta.author} onChange={handleChange} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontSize: '0.85em', fontWeight: 600 }}>Subject</span>
          <input type="text" name="subject" value={meta.subject} onChange={handleChange} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontSize: '0.85em', fontWeight: 600 }}>Keywords</span>
          <input type="text" name="keywords" value={meta.keywords} onChange={handleChange} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontSize: '0.85em', fontWeight: 600 }}>Creator</span>
          <input type="text" name="creator" value={meta.creator} onChange={handleChange} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontSize: '0.85em', fontWeight: 600 }}>Producer</span>
          <input type="text" name="producer" value={meta.producer} onChange={handleChange} />
        </label>
      </div>
    </aside>
  )
}

export function MetaView() {
  const { files, activeId, results, setStatus, setResults, reset, setTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [resultsOpen, setResultsOpen] = useState(true)
  const [meta, setMeta] = useState<PdfMetadata>({ title: '', author: '', subject: '', keywords: '', creator: '', producer: '' })

  const current = files.find((file) => file.id === activeId)
  const currentResults = current ? results.filter((result) => result.fileId === current.id) : []

  useEffect(() => {
    if (current) {
      getPdfMetadata(current.file).then(setMeta).catch(console.error)
    }
  }, [current])

  async function processAll() {
    if (!files.length) return toast.error('Add at least one PDF first.')
    setWorking(true)
    const output = []
    try {
      for (const file of files) {
        setStatus(file.id, 'processing')
        const result = await setPdfMetadata(file, meta)
        output.push(...result)
        setStatus(file.id, 'done')
      }
      setResults(output)
      setResultsOpen(true)
      toast.success(`${output.length} PDF ${output.length === 1 ? 'file is' : 'files are'} updated.`)
    }
    catch (err) {
      console.error(err)
      toast.error('One of the PDFs could not be updated.')
      files.forEach((file) => setStatus(file.id, 'error'))
    }
    finally { setWorking(false) }
  }

  async function downloadAll() {
    if (!results.length) return toast.message('Update your PDFs first.')
    if (results.length === 1) {
       return download(results[0].name, results[0].bytes)
    }
    const zip = new JSZip()
    results.forEach((result) => zip.file(result.name, result.bytes))
    download('metadata-pdfs.zip', new Uint8Array(await zip.generateAsync({ type: 'uint8array' })), 'application/zip')
  }

  function startOver() {
    files.forEach((file) => forgetPreview(file.file))
    reset()
  }

  if (!files.length) return (
    <div className="toolEmptyState">
      <div className="toolHero">
        <h2>Metadata & Compare</h2>
        <p>Edit PDF metadata properties.</p>
        <Upload />
      </div>
    </div>
  )

  return (
    <div className="toolWorkspace">
      <div className="workspace" style={{ gridTemplateColumns: '1fr auto' }}>
        <Queue files={files} activeId={activeId} />
        <MetaSettings current={current} meta={meta} setMeta={setMeta} />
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
            {working ? <LoaderCircle className="spin" /> : <Settings />}
            {working ? 'Applying…' : 'Apply Metadata'}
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
