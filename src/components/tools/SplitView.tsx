import { useRef, useState, useEffect } from 'react'
import { Download, Scissors } from 'lucide-react'
import { toast } from 'sonner'
import { download, buildZip } from '../../services/fileHelpers'
import { splitPdf } from '../../services/pdfCore'
import { forgetPreview } from '../../services/previewCache'
import { usePdfStore } from '../../store'
import { Queue } from '../Queue'
import { EmptyState } from '../common/EmptyState'
import { SuccessScreen } from '../common/SuccessScreen'
import { ToolFooter } from '../common/ToolFooter'
import { Viewer } from '../Viewer'
import { Editor } from '../Editor'
import { useBatchProcess } from '../../hooks/useBatchProcess'

export function SplitView() {
  const files = usePdfStore(s => s.files)
  const activeId = usePdfStore(s => s.activeId)
  const points = usePdfStore(s => s.points)
  const results = usePdfStore(s => s.results)
  const setStatus = usePdfStore(s => s.setStatus)
  const setResults = usePdfStore(s => s.setResults)
  const reset = usePdfStore(s => s.reset)
  const setTool = usePdfStore(s => s.setTool)

  const mainRef = useRef<HTMLElement>(null)

  const current = files.find((file) => file.id === activeId)


  // The retry action in a toast outlives the render that made it, so it
  // goes through a ref rather than closing over a stale runner.
  const processAllRef = useRef<(() => Promise<void>) | null>(null)
  const { working, progress, processAll, cancel } = useBatchProcess({
    run: ({ file, onProgress, signal }) => splitPdf(file, points[file.id] ?? [], onProgress, signal),
    onFileFailed: () => ({
      description: 'One of the PDFs could not be split.',
      action: { label: 'Try Again', onClick: () => void processAllRef.current?.() },
    }),
    onCancelled: () => 'Split cancelled.',
  })

  useEffect(() => {
    processAllRef.current = processAll
  }, [processAll])

  async function downloadAll() {
    if (!results.length) return toast.message('Split your PDFs first.')
    download('split-pdfs.zip', await buildZip(results.map((result) => ({ name: result.name, bytes: result.bytes }))), 'application/zip')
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
        onCancel={cancel}
      />
    </div>
  )
}
