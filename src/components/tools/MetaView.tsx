import { useEffect, useRef, useState } from 'react'
import JSZip from 'jszip'
import { Download, Settings } from 'lucide-react'
import { toast } from 'sonner'
import { download } from '../../services/fileHelpers'
import { getPdfMetadata, setPdfMetadata, PdfMetadata } from '../../services/pdfMeta'
import { forgetPreview } from '../../PagePreview'
import { usePdfStore } from '../../store'
import { Queue } from '../Queue'
import { EmptyState } from '../common/EmptyState'
import { SuccessScreen } from '../common/SuccessScreen'
import { ToolFooter } from '../common/ToolFooter'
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
    <aside className="editor meta-aside">
      <div className="panelHeading">
        <span>EDIT METADATA</span>
      </div>
      
      <div className="splitList meta-form">
        <label className="meta-label">
          <span>Title</span>
          <input type="text" name="title" className="input" value={meta.title} onChange={handleChange} />
        </label>
        <label className="meta-label">
          <span>Author</span>
          <input type="text" name="author" className="input" value={meta.author} onChange={handleChange} />
        </label>
        <label className="meta-label">
          <span>Subject</span>
          <input type="text" name="subject" className="input" value={meta.subject} onChange={handleChange} />
        </label>
        <label className="meta-label">
          <span>Keywords</span>
          <input type="text" name="keywords" className="input" value={meta.keywords} onChange={handleChange} />
        </label>
        <label className="meta-label">
          <span>Creator</span>
          <input type="text" name="creator" className="input" value={meta.creator} onChange={handleChange} />
        </label>
        <label className="meta-label">
          <span>Producer</span>
          <input type="text" name="producer" className="input" value={meta.producer} onChange={handleChange} />
        </label>
      </div>
    </aside>
  )
}

export function MetaView() {
  const files = usePdfStore(s => s.files)
  const activeId = usePdfStore(s => s.activeId)
  const results = usePdfStore(s => s.results)
  const setStatus = usePdfStore(s => s.setStatus)
  const setResults = usePdfStore(s => s.setResults)
  const reset = usePdfStore(s => s.reset)
  const setTool = usePdfStore(s => s.setTool)
  const [working, setWorking] = useState(false)
  const [progress, setProgress] = useState<number | undefined>(undefined)
  const abortControllerRef = useRef<AbortController | null>(null)

  const [meta, setMeta] = useState<PdfMetadata>({ title: '', author: '', subject: '', keywords: '', creator: '', producer: '' })

  const current = files.find((file) => file.id === activeId)


  useEffect(() => {
    let cancelled = false
    if (current) {
      getPdfMetadata(current)
        .then((m) => { if (!cancelled) setMeta(m) })
        .catch(console.error)
    }
    return () => { cancelled = true }
  }, [current])

  async function processAll() {
    if (!files.length) return toast.error('Add at least one PDF first.')
    setWorking(true)
    const output = []
    let currentFileId: string | null = null
    try {
      let i = 0
      abortControllerRef.current = new AbortController()
      for (const file of files) {
        if (abortControllerRef.current.signal.aborted) throw new Error('Aborted')
        currentFileId = file.id
        setStatus(file.id, 'processing')
        const result = await setPdfMetadata(file, meta, (p) => setProgress((i + p) / files.length), abortControllerRef.current.signal)
        output.push(...result)
        setStatus(file.id, 'done')
        i++
      }
      setResults(output)

    }
    catch (e: any) {
      if (e.message !== 'Aborted') {
        toast.error('One of the PDFs could not be updated.')
        if (currentFileId) setStatus(currentFileId, 'error')
      } else {
        toast.message('Update cancelled.')
      }
    }
    finally { 
      setWorking(false)
      setProgress(undefined)
      abortControllerRef.current = null
    }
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

  if (results.length > 0) {
    return (
      <SuccessScreen 
        title="Metadata Updated!"
        description="Your PDF metadata has been successfully updated."
        actions={
          <>
            <button className="secondary" onClick={() => setResults([])}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResults([]); startOver(); }}>Update Another</button>
            <button className="primary" onClick={downloadAll}>
              <Download size={18} style={{ marginRight: 8 }} /> Download
            </button>
          </>
        }
      />
    )
  }

  if (!files.length) {
    return (
      <EmptyState 
        title="Edit PDF Metadata"
        description="Change the author, title, keywords, creator, and other metadata fields."
      />
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-sidebar-left">
        <Queue files={files} activeId={activeId} />
        <MetaSettings current={current} meta={meta} setMeta={setMeta} />
      </div>
      <ToolFooter 
        onClear={() => setResults([])}
        onProcess={processAll}
        isProcessing={working}
        processLabel={progress !== undefined ? `Updating... ${Math.round(progress * 100)}%` : "Update Metadata"}
        processIcon={<Settings size={18} />}
        processDisabled={!files.length}
        progress={progress}
        onCancel={() => abortControllerRef.current?.abort()}
      />
    </div>
  )
}
