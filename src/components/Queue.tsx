import { FileText, X, GripVertical, Camera } from 'lucide-react'
import { toast } from 'sonner'
import { usePdfStore } from '../store'
import { forgetPreview } from '../PagePreview'
import { Upload } from './Upload'
import type { PdfFile } from '../types'
import { motion, AnimatePresence } from 'framer-motion'
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

const formatBytes = (bytes: number) => bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

function SortableQueueItem({ file, activeId }: { file: PdfFile; activeId: string | null }) {
  const { active, remove } = usePdfStore()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: file.id })
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : 1, position: 'relative' as const }

  const removeFile = (e: React.MouseEvent) => { 
    e.stopPropagation()
    forgetPreview(file.file)
    remove(file.id)
    toast.message(`${file.name} removed`) 
  }

  return (
    <motion.div 
      layout 
      initial={{ opacity: 0, scale: 0.95 }} 
      animate={{ opacity: 1, scale: 1 }} 
      exit={{ opacity: 0, scale: 0.95, height: 0, marginBottom: 0 }} 
      transition={{ duration: 0.2 }}
      ref={setNodeRef}
      style={style}
      className={`fileItem ${activeId === file.id ? 'selected' : ''}`}
    >
      <div className="fileSelect" style={{ paddingLeft: 4 }}>
        <div {...attributes} {...listeners} style={{ padding: '8px 4px', cursor: 'grab', color: '#64748b', display: 'flex', alignItems: 'center' }}>
          <GripVertical size={14} />
        </div>
        <button style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 9, textAlign: 'left', background: 'transparent', padding: '6px 0', minWidth: 0 }} onClick={() => active(file.id)} aria-label={`Select ${file.name}`}>
          <FileText style={{ flexShrink: 0 }} />
          <span style={{ minWidth: 0, flex: 1 }}>
            <b style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{file.name}</b>
            <small style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#64748b', fontSize: 10, marginTop: 4 }}>
              {file.pages} pages · {formatBytes(file.size)}
            </small>
          </span>
          <i className={file.status} style={{ width: 6, height: 6, borderRadius: '50%', flexShrink: 0, background: file.status === 'error' ? '#ef4444' : file.status === 'processing' ? '#eab308' : '#22c55e' }} />
        </button>
        <button className="removeFile" aria-label={`Remove ${file.name}`} title={`Remove ${file.name}`} onClick={removeFile}>
          <X />
        </button>
      </div>
    </motion.div>
  )
}

export function Queue({ files, activeId }: { files: PdfFile[]; activeId: string | null }) {
  const { reorderFiles, setTool } = usePdfStore()
  
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor)
  )

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (over && active.id !== over.id) {
      const oldIndex = files.findIndex(f => f.id === active.id)
      const newIndex = files.findIndex(f => f.id === over.id)
      reorderFiles(oldIndex, newIndex)
    }
  }

  return (
    <aside className="queue">
      <div className="panelHeading">
        <span>YOUR FILES</span>
        <span>{files.length}</span>
      </div>
      <div className="fileList">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={files.map(f => f.id)} strategy={verticalListSortingStrategy}>
            <AnimatePresence initial={false}>
              {files.map((file) => (
                <SortableQueueItem key={file.id} file={file} activeId={activeId} />
              ))}
            </AnimatePresence>
          </SortableContext>
        </DndContext>
      </div>
      <div style={{ marginTop: 14, display: 'flex', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}><Upload compact /></div>
        <button 
          className="uploadCompact" 
          onClick={() => setTool('scan')} 
          style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center', padding: '0 12px' }}
        >
          <Camera size={16} /> Scan
        </button>
      </div>
    </aside>
  )
}
