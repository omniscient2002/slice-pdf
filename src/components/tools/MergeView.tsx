import { useState, useEffect } from 'react'
import { Download, Files as MergeIcon, LoaderCircle, Check, X } from 'lucide-react'
import { toast } from 'sonner'
import { mergePdfs } from '../../services/pdfCore'
import { download } from '../../pdf'
import { usePdfStore } from '../../store'
import { Upload } from '../Upload'
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core'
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
          <small>{file.pages} pages • {(file.size / 1024 / 1024).toFixed(2)} MB</small>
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
  const { files, remove, reset, setTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<any>(null)
  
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

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor)
  )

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
      const orderedFiles = fileOrder.map(id => files.find(f => f.id === id)!)
      const output = await mergePdfs(orderedFiles)
      setResult(output)
      toast.success('PDFs merged successfully!')
    } catch (e) {
      console.error(e)
      toast.error('Failed to merge PDFs.')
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
      <div className="toolEmptyState">
        <div className="toolHero">
          <div style={{ background: 'var(--success)', color: 'white', width: 64, height: 64, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
            <Check size={32} />
          </div>
          <h2>Merge Complete!</h2>
          <p>Your PDFs have been successfully merged into a single document.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32 }}>
            <button className="secondary" onClick={() => setResult(null)}>← Back to Editor</button>
            <button className="secondary" onClick={() => { reset(); setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { reset(); setResult(null); setFileOrder([]) }}>Start Over</button>
            <button className="primary" onClick={() => download(result.name, result.bytes)}>
              <Download size={18} style={{ marginRight: 8 }} /> Download PDF
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!files.length) {
    return (
      <div className="toolEmptyState">
        <div className="toolHero">
          <h2>Merge PDF</h2>
          <p>Combine PDFs in the order you want with the easiest PDF merger available.</p>
          <Upload />
        </div>
      </div>
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-merge">
        <div style={{ width: '100%', maxWidth: 600 }}>
          <div style={{ textAlign: 'center', marginBottom: 30 }}>
            <h3>Arrange your files</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>Drag and drop to reorder files. They will be merged from top to bottom.</p>
          </div>
          
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={fileOrder} strategy={verticalListSortingStrategy}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {fileOrder.map(id => {
                  const file = files.find(f => f.id === id)
                  if (!file) return null
                  return <SortableFileItem key={id} id={id} file={file} onRemove={handleRemove} />
                })}
              </div>
            </SortableContext>
          </DndContext>
          
          <div style={{ marginTop: 24 }}>
             <Upload compact />
          </div>
          <div style={{ display: 'flex', gap: 12, marginTop: 40, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button className="secondary" onClick={() => { reset(); setFileOrder([]) }}>Clear files</button>
          </div>
        </div>
      </div>

      <footer className="toolFooter">
        <div />
        <div className="footerActions">
          <button className="primary" onClick={processMerge} disabled={working || files.length < 2}>
            {working ? <LoaderCircle className="spin" /> : <MergeIcon />}
            {working ? 'Merging…' : 'Merge PDFs'}
          </button>
        </div>
      </footer>
    </div>
  )
}
