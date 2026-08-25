import { useRef, useState } from 'react'
import JSZip from 'jszip'
import { Download, Scissors } from 'lucide-react'
import { toast } from 'sonner'
import { download } from '../../services/fileHelpers'
import { splitPdf } from '../../services/pdfCore'
import { forgetPreview } from '../../PagePreview'
import { usePdfStore } from '../../store'
import { Queue } from '../Queue'
import { EmptyState } from '../common/EmptyState'
import { SuccessScreen } from '../common/SuccessScreen'
import { ToolFooter } from '../common/ToolFooter'
import { Viewer } from '../Viewer'
import { Editor } from '../Editor'

export function SplitView() {
  const files = usePdfStore(s => s.files)
  const activeId = usePdfStore(s => s.activeId)
  const points = usePdfStore(s => s.points)
  const results = usePdfStore(s => s.results)
  const setStatus = usePdfStore(s => s.setStatus)
  const setResults = usePdfStore(s => s.setResults)
  const reset = usePdfStore(s => s.reset)
  const setTool = usePdfStore(s => s.setTool)
  const [working, setWorking] = useState(false)
  const [progress, setProgress] = useState<number | undefined>(undefined)
  const abortControllerRef = useRef<AbortController | null>(null)

  const mainRef = useRef<HTMLElement>(null)

  const current = files.find((file) => file.id === activeId)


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
        output.push(...await splitPdf(file, points[file.id] ?? [], (p) => setProgress((i + p) / files.length), abortControllerRef.current.signal))
        setStatus(file.id, 'done')
        i++
      }
      setResults(output)

    } catch (e: any) {
      if (e.message !== 'Aborted') {
        toast.error('One of the PDFs could not be split.', { action: { label: 'Try Again', onClick: processAll } })
        if (currentFileId) setStatus(currentFileId, 'error')
      } else {
        toast.message('Split cancelled.')
      }
    } finally { 
      setWorking(false)
      setProgress(undefined)
      abortControllerRef.current = null
    }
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
      <SuccessScreen 
        title="Split Complete!"
        description={`Your PDFs have been successfully split into ${results.length} files.`}
        actions={
          <>
            <button className="secondary" onClick={() => setResults([])}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResults([]); startOver(); }}>Split Another</button>
            <button className="primary" onClick={downloadAll}>
              <Download size={18} style={{ marginRight: 8 }} /> Download ZIP
            </button>
          </>
        }
      />
    )
  }

  if (!files.length) {
    return (
      <EmptyState 
        title="Split PDF"
        description="Separate one page or a whole set for easy conversion into independent PDF files."
      />
    )
  }

  return (
    <div className="toolWorkspace workspace-split-container">
      <div className="workspace workspace-split">
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <Queue files={files} activeId={activeId} />
        </div>
        <div className="split-content-area">
          <Viewer current={current} mainRef={mainRef} />
          <Editor current={current} />
        </div>
      </div>
      <ToolFooter 
        onClear={() => setResults([])}
        onProcess={processAll}
        isProcessing={working}
        processLabel={progress !== undefined ? `Splitting... ${Math.round(progress * 100)}%` : "Split all PDFs"}
        processIcon={<Scissors size={18} />}
        processDisabled={!files.length}
        progress={progress}
        showUpload={false}
        onCancel={() => abortControllerRef.current?.abort()}
      />
    </div>
  )
}
