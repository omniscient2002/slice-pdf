import { useRef, useState } from 'react'
import { Download, Wrench } from 'lucide-react'
import { toast } from 'sonner'
import { download, buildZip } from '../../services/fileHelpers'
import { repairPdf } from '../../services/pdfRepair'
import { forgetPreview } from '../../services/previewCache'
import { usePdfStore } from '../../store'
import { Queue } from '../Queue'
import { EmptyState } from '../common/EmptyState'
import { SuccessScreen } from '../common/SuccessScreen'
import { ToolFooter } from '../common/ToolFooter'
import { useBatchProcess } from '../../hooks/useBatchProcess'

export function RepairView() {
  const files = usePdfStore(s => s.files)
  const activeId = usePdfStore(s => s.activeId)
  const results = usePdfStore(s => s.results)
  const setStatus = usePdfStore(s => s.setStatus)
  const setResults = usePdfStore(s => s.setResults)
  const reset = usePdfStore(s => s.reset)
  const setTool = usePdfStore(s => s.setTool)


  const current = files.find((file) => file.id === activeId)


  const { working, progress, processAll, cancel } = useBatchProcess({
    run: ({ file, onProgress, signal }) => repairPdf(file, onProgress, signal),
    onFileFailed: () => 'One of the PDFs could not be repaired. It may be too corrupted.',
    onCancelled: () => 'Repair cancelled.',
  })

  async function downloadAll() {
    if (!results.length) return toast.message('Repair your PDFs first.')
    if (results.length === 1) {
       return download(results[0].name, results[0].bytes)
    }
    download('repaired-pdfs.zip', await buildZip(results.map((result) => ({ name: result.name, bytes: result.bytes }))), 'application/zip')
  }

  function startOver() {
    files.forEach((file) => forgetPreview(file.file))
    reset()
  }

  if (results.length > 0) {
    return (
      <SuccessScreen 
        title="Repair Complete!"
        description="Your PDFs have been successfully repaired."
        actions={
          <>
            <button className="secondary" onClick={() => setResults([])}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResults([]); startOver(); }}>Repair Another</button>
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
        title="Repair PDF"
        description="Repair broken, corrupted, or damaged PDFs by recovering data from them."
      />
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-split-2">
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <Queue files={files} activeId={activeId} />
        </div>
        <div className="repair-container">
          {current && (
            <div className="repair-info">
              <span className="eyebrow">SELECTED DOCUMENT</span>
              <h2 className="clamp-2">{current.name}</h2>
              <p>Click Repair to recover data from this file.</p>
            </div>
          )}
        </div>
      </div>
      <ToolFooter 
        onClear={() => setResults([])}
        onProcess={processAll}
        isProcessing={working}
        processLabel={progress !== undefined ? `Repairing... ${Math.round(progress * 100)}%` : "Repair PDFs"}
        processIcon={<Wrench size={18} />}
        processDisabled={!files.length}
        progress={progress}
        onCancel={cancel}
      />
    </div>
  )
}
