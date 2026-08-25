import { useRef, useState } from 'react'
import JSZip from 'jszip'
import { Download, Crop } from 'lucide-react'
import { toast } from 'sonner'
import { download } from '../../services/fileHelpers'
import { cropPdf, CropOptions } from '../../services/pdfCrop'
import { forgetPreview } from '../../PagePreview'
import { usePdfStore } from '../../store'
import { Queue } from '../Queue'
import { EmptyState } from '../common/EmptyState'
import { SuccessScreen } from '../common/SuccessScreen'
import { ToolFooter } from '../common/ToolFooter'
import { CropViewer } from './CropViewer'


export function CropView() {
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

  const [options, setOptions] = useState<CropOptions>({ topPercent: 0, bottomPercent: 0, leftPercent: 0, rightPercent: 0 })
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
        const result = await cropPdf(file, options, (p) => setProgress((i + p) / files.length), abortControllerRef.current.signal)
        output.push(...result)
        setStatus(file.id, 'done')
        i++
      }
      setResults(output)

    } catch (e: any) {
      if (e.message !== 'Aborted') {
        console.error(e)
        toast.error('One of the PDFs could not be cropped.')
        if (currentFileId) setStatus(currentFileId, 'error')
      } else {
        toast.message('Crop cancelled.')
      }
    }
    finally { 
      setWorking(false)
      setProgress(undefined)
      abortControllerRef.current = null
    }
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
      <SuccessScreen 
        title="Crop Complete!"
        description="Your PDFs have been successfully cropped."
        actions={
          <>
            <button className="secondary" onClick={() => setResults([])}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResults([]); startOver(); }}>Crop Another</button>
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
        title="Crop PDF"
        description="Trim PDF margins, change page size and set up N-up document layouts."
      />
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-sidebar-left">
        <Queue files={files} activeId={activeId} />
        <CropViewer current={current} mainRef={mainRef} options={options} setOptions={setOptions} />
      </div>
      <ToolFooter 
        onClear={() => setResults([])}
        onProcess={processAll}
        isProcessing={working}
        processLabel={progress !== undefined ? `Cropping... ${Math.round(progress * 100)}%` : "Crop PDFs"}
        processIcon={<Crop size={18} />}
        processDisabled={!files.length}
        progress={progress}
        onCancel={() => abortControllerRef.current?.abort()}
      />
    </div>
  )
}
