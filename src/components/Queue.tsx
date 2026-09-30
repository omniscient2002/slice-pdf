import { useState, useEffect } from 'react'
import { FileText, X, GripVertical, Download, ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { usePdfStore } from '../store'
import { formatBytes, download, buildZip } from '../services/fileHelpers'
import { forgetPreview } from '../services/previewCache'
import { Upload } from './Upload'
import type { PdfFile } from '../types'
import { motion, AnimatePresence } from 'framer-motion'
import { DndContext, closestCenter, DragEndEvent } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useDndSensors } from '../hooks/useDndSensors'



function SortableQueueItem({ file, activeId, renderFileMeta }: { file: PdfFile; activeId: string | null; renderFileMeta?: (file: PdfFile) => React.ReactNode }) {
  const active = usePdfStore(s => s.active)
  const remove = usePdfStore(s => s.remove)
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
      <div className="fileSelect" style={{ paddingLeft: 4, cursor: isDragging ? 'grabbing' : 'grab', touchAction: 'none' }} {...attributes} {...listeners}>
        <div className="queue-drag-handle" role="button" tabIndex={0} aria-label="Reorder file">
          <GripVertical size={14} />
        </div>
        <button 
          className="queue-file-btn"
          onClick={(e) => { e.stopPropagation(); active(file.id); }} 
          aria-label={`Select ${file.name}`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <FileText style={{ flexShrink: 0, opacity: 0.5 }} />
          <span className="fileSelect" style={{ minWidth: 0, display: 'block' }}>
            <b className="clamp-2">{file.name}</b>
            <small style={{ display: 'block' }}>
              {file.pages} pages · {formatBytes(file.size)}
            </small>
          </span>
        </button>
        <button className="removeFile" aria-label={`Remove ${file.name}`} title={`Remove ${file.name}`} onClick={removeFile} onPointerDown={(e) => e.stopPropagation()}>
          <X size={16} />
        </button>
      </div>
      {renderFileMeta && (
        <div className="queue-file-meta" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
          {renderFileMeta(file)}
        </div>
      )}
    </motion.div>
  )
}

export function Queue({ files, activeId, renderFileMeta }: { files: PdfFile[]; activeId: string | null; renderFileMeta?: (file: PdfFile) => React.ReactNode }) {
  const reorderFiles = usePdfStore(s => s.reorderFiles)
  const setTool = usePdfStore(s => s.setTool)
  
  const sensors = useDndSensors()

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (over && active.id !== over.id) {
      const oldIndex = files.findIndex(f => f.id === active.id)
      const newIndex = files.findIndex(f => f.id === over.id)
      reorderFiles(oldIndex, newIndex)
    }
  }

  async function downloadAll() {
    if (!files.length) return toast.message('No files to download.')
    const entries = await Promise.all(files.map(async (f) => ({
      name: f.name,
      bytes: f.bytes ? new Uint8Array(f.bytes) : new Uint8Array(await f.file.arrayBuffer())
    })))
    download('all-files.zip', await buildZip(entries), 'application/zip')
  }

  const [isMobileOpen, setIsMobileOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
  )

  // matchMedia fires only when the breakpoint is crossed, avoiding a resize handler.
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches)
    setIsMobile(mq.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  return (
    <aside className="queue">
      <div 
        className={`panelHeading queue-heading ${isMobile && !isMobileOpen ? 'mobile-closed' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => setIsMobileOpen(!isMobileOpen)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setIsMobileOpen(!isMobileOpen) } }}
      >
        <span className="queue-heading-title">
          YOUR FILES 
          {isMobile && (
            <ChevronDown size={16} className={`queue-heading-toggle ${isMobileOpen ? 'open' : ''}`} style={{ color: 'var(--text-muted)' }} />
          )}
        </span>
        <div className="queue-heading-stats">
          <span>{files.length}</span>
          {files.length > 0 && (
            <button onClick={(e) => { e.stopPropagation(); downloadAll(); }} aria-label="Download All ZIP" className="queue-download-btn">
              <Download size={14} />
            </button>
          )}
        </div>
      </div>
      
      {(!isMobile || isMobileOpen) && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
          <div className="fileList">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext items={files.map(f => f.id)} strategy={verticalListSortingStrategy}>
                <AnimatePresence initial={false}>
                  {files.map((file) => (
                    <SortableQueueItem key={file.id} file={file} activeId={activeId} renderFileMeta={renderFileMeta} />
                  ))}
                </AnimatePresence>
              </SortableContext>
            </DndContext>
          </div>
          <div className="queue-upload-wrapper">
            <Upload compact />
          </div>
        </motion.div>
      )}
    </aside>
  )
}
