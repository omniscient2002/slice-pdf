import { useState } from 'react'
import { FileText, X, GripVertical, Camera, Download } from 'lucide-react'
import { toast } from 'sonner'
import JSZip from 'jszip'
import { usePdfStore } from '../store'
import { forgetPreview } from '../PagePreview'
import { Upload } from './Upload'
import { ScanCombineModal } from './tools/ScanCombineModal'
import { download } from '../services/fileHelpers'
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
      <div className="fileSelect" style={{ paddingLeft: 4, cursor: isDragging ? 'grabbing' : 'grab', touchAction: 'none' }} {...attributes} {...listeners}>
        <div style={{ padding: '8px 4px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center' }}>
          <GripVertical size={14} />
        </div>
        <button 
          style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 9, textAlign: 'left', background: 'transparent', padding: '6px 0', minWidth: 0, cursor: 'pointer', color: 'inherit' }} 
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
    </motion.div>
  )
}

export function Queue({ files, activeId }: { files: PdfFile[]; activeId: string | null }) {
  const { reorderFiles, setTool } = usePdfStore()
  const [showScanModal, setShowScanModal] = useState(false)
  
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { distance: 5 } }),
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

  async function downloadAll() {
    if (!files.length) return toast.message('No files to download.')
    const zip = new JSZip()
    for (const f of files) {
      zip.file(f.name, f.file)
    }
    const zipBytes = await zip.generateAsync({ type: 'uint8array' })
    download('all-files.zip', new Uint8Array(zipBytes), 'application/zip')
  }

  const [isMobileOpen, setIsMobileOpen] = useState(false)
  const isMobile = window.innerWidth < 768

  return (
    <aside className="queue">
      <div className="panelHeading" onClick={() => setIsMobileOpen(!isMobileOpen)} style={{ cursor: isMobile ? 'pointer' : 'default', marginBottom: isMobile && !isMobileOpen ? 0 : 24 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          YOUR FILES 
          {isMobile && (
            <span style={{ display: 'inline-block', transform: isMobileOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>▾</span>
          )}
        </span>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span>{files.length}</span>
          {files.length > 0 && (
            <button onClick={(e) => { e.stopPropagation(); downloadAll(); }} aria-label="Download All ZIP" style={{ background: 'transparent', padding: '4px', cursor: 'pointer', color: 'var(--accent-primary)' }}>
              <Download size={14} />
            </button>
          )}
        </div>
      </div>
      
      {(!isMobile || isMobileOpen) && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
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
          <div style={{ marginTop: 14, display: 'flex', gap: 8, flexDirection: 'column' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '100%' }}><Upload compact /></div>
              <button 
                className="uploadCompact" 
                onClick={() => setShowScanModal(true)} 
                style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center', padding: '16px', minWidth: '100%' }}
              >
                <Camera size={16} /> Scan & Combine
              </button>
            </div>
          </div>
        </motion.div>
      )}
      {showScanModal && <ScanCombineModal onClose={() => setShowScanModal(false)} />}
    </aside>
  )
}
