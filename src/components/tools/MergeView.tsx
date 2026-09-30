import { useState, useEffect } from 'react'
import { Download, Files as MergeIcon, X } from 'lucide-react'
import { toast } from 'sonner'
import { mergePdfs } from '../../services/pdfCore'
import { download, formatBytes } from '../../services/fileHelpers'
import { usePdfStore } from '../../store'
import { EmptyState } from '../common/EmptyState'
import { SuccessScreen } from '../common/SuccessScreen'
import { ToolFooter } from '../common/ToolFooter'
import { Upload } from '../Upload'
import type { ProcessedOutput } from '../../types'
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { DndContext, closestCenter, DragEndEvent } from '@dnd-kit/core'
import { useDndSensors } from '../../hooks/useDndSensors'
import { CSS } from '@dnd-kit/utilities'
import type { PdfFile } from '../../types'

function SortableFileItem({ id, file, onRemove }: { id: string, file: PdfFile, onRemove: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id })
  const style = { transform: CSS.Transform.toString(transform), transition }

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners} className="fileItem">
      <div className="fileSelect" style={{ minWidth: 0, paddingRight: 40 }}>
        <MergeIcon style={{ flexShrink: 0 }} />
        <span style={{ minWidth: 0 }}>
          <b className="clamp-2">{file.name}</b>
          <small>{file.pages} pages • {formatBytes(file.size)}</small>
        </span>
        <button 
          className="removeFile" 
          onClick={(e) => { e.stopPropagation(); onRemove(id) }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <X size={14} />
        </button>
      </div>
    </div>
  )
}

export function MergeView() {
  const files = usePdfStore(s => s.files)
  const remove = usePdfStore(s => s.remove)
  const reset = usePdfStore(s => s.reset)
  const continueToken = usePdfStore(s => s.continueToken)
  const setTool = usePdfStore(s => s.setTool)
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<ProcessedOutput | null>(null)
  // A carried-in result replaces whatever this view was showing: the
  // success screen describes the file that was just produced, not the one
  // now in the workspace. Matters most when carrying into this same tool,
  // where the router sees no path change and nothing else would reset.
  useEffect(() => { setResult(null) }, [continueToken])
  const [normalizeToA4, setNormalizeToA4] = useState(false)
  
  // Local state to manage order so we don't mess up global store while dragging
  const [fileOrder, setFileOrder] = useState<string[]>([])
  
  // Sync files from global store into local order state
  useEffect(() => {
    if (result) return
    const missing = files.filter(f => !fileOrder.includes(f.id)).map(f => f.id)
    if (missing.length > 0) {
      setFileOrder(prev => [...prev, ...missing])
    }
  }, [files, fileOrder, result])

  const sensors = useDndSensors()

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (over && active.id !== over.id) {
      setFileOrder((items) => {
        const oldIndex = items.indexOf(String(active.id))
        const newIndex = items.indexOf(String(over.id))
        const newItems = [...items]
        newItems.splice(oldIndex, 1)
        newItems.splice(newIndex, 0, String(active.id))
        return newItems
      })
    }
  }

  async function processMerge() {
    if (files.length < 2) return toast.error('Add at least two PDFs to merge.')
    setWorking(true)
    try {
      const orderedFiles = fileOrder.map(id => files.find(f => f.id === id)).filter(Boolean) as PdfFile[]
      const output = await mergePdfs(orderedFiles, { normalizeToA4 })
      setResult(output)
    } catch (e) {
      console.error(e)
      toast.error('Failed to merge PDFs: ' + String(e), { action: { label: 'Try Again', onClick: processMerge } })
    } finally {
      setWorking(false)
    }
  }

  function handleRemove(id: string) {
    setFileOrder(prev => prev.filter(fid => fid !== id))
    remove(id)
  }

  if (result) {
    return (
      <SuccessScreen
        outputs={result ? [result] : []}
        title="Merge Complete!"
        description="Your PDFs have been successfully merged into a single document."
        actions={
          <>
            <button className="secondary" onClick={() => setResult(null)}>← Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResult(null); setFileOrder([]); reset() }}>Start Over</button>
            <button className="primary" onClick={() => download(result.name, result.bytes)}>
              <Download size={18} /> Download PDF
            </button>
          </>
        }
      />
    )
  }

  if (!files.length) {
    return (
      <EmptyState 
        title="Merge PDF"
        description="Combine PDFs in the order you want with the easiest PDF merger available."
      />
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-merge">
        <div style={{ width: '100%', maxWidth: 600 }}>
          <div className="merge-header">
            <h3>Arrange your files</h3>
            <p>Drag and drop to reorder files. They will be merged from top to bottom.</p>
          </div>
          
          <div style={{ marginBottom: 'var(--space-4)', display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <input
              type="checkbox"
              id="normalizeA4"
              checked={normalizeToA4}
              onChange={e => setNormalizeToA4(e.target.checked)}
              style={{ width: 16, height: 16, cursor: 'pointer' }}
            />
            <label htmlFor="normalizeA4" style={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', cursor: 'pointer' }}>
              Normalize all pages to A4
            </label>
          </div>
          
          <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
            <SortableContext items={fileOrder} strategy={verticalListSortingStrategy}>
              <div className="merge-list">
                {fileOrder.map(id => {
                  const file = files.find(f => f.id === id)
                  if (!file) return null
                  return <SortableFileItem key={id} id={id} file={file} onRemove={handleRemove} />
                })}
              </div>
            </SortableContext>
          </DndContext>
          
          <div style={{ marginTop: 'var(--space-6)' }}>
             <Upload compact />
          </div>
          <div className="merge-actions">
            <button className="secondary" onClick={() => { setFileOrder([]); reset() }}>Clear files</button>
          </div>
        </div>
      </div>

      <ToolFooter
        onClear={() => setFileOrder([])}
        onProcess={processMerge}
        isProcessing={working}
        processLabel="Merge PDFs"
        processIcon={<MergeIcon size={18} />}
        processDisabled={files.length < 2}
      />
    </div>
  )
}
