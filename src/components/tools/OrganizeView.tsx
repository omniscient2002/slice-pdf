import { useState, useEffect } from 'react'
import { Download, ArrowLeftRight, LoaderCircle, Check, RotateCw, Copy, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { organizePdf } from '../../services/pdfCore'
import { download } from '../../services/fileHelpers'
import { usePdfStore } from '../../store'
import { Upload } from '../Upload'
import { PagePreview } from '../../PagePreview'
import { SortableContext, useSortable, rectSortingStrategy } from '@dnd-kit/sortable'
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'

interface PageData {
  id: string
  index: number // original 1-indexed
  rotation: number // 0, 90, 180, 270
}

function SortablePageItem({ 
  page, 
  file, 
  onRotate, 
  onDuplicate, 
  onRemove 
}: { 
  page: PageData, 
  file: File, 
  onRotate: (id: string) => void,
  onDuplicate: (id: string) => void,
  onRemove: (id: string) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: page.id })
  const style = { transform: CSS.Transform.toString(transform), transition, touchAction: 'none' as const }

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners} className="organizePageWrap">
      <div className="page" style={{ transform: `rotate(${page.rotation}deg)`, transition: 'transform 0.3s ease' }}>
        <PagePreview file={file} pageNumber={page.index} />
      </div>
      <div className="pageActions">
        <button onClick={(e) => { e.stopPropagation(); onRotate(page.id) }} title="Rotate"><RotateCw size={14} /></button>
        <button onClick={(e) => { e.stopPropagation(); onDuplicate(page.id) }} title="Duplicate"><Copy size={14} /></button>
        <button onClick={(e) => { e.stopPropagation(); onRemove(page.id) }} className="danger" title="Delete"><Trash2 size={14} /></button>
      </div>
      <small>PAGE {page.index}</small>
    </div>
  )
}

export function OrganizeView() {
  const { files, activeId, reset, setTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<any>(null)
  
  const current = files.find((file) => file.id === activeId)
  
  const [pages, setPages] = useState<PageData[]>([])
  
  useEffect(() => {
    if (current && pages.length === 0 && !result) {
      const initialPages = Array.from({ length: current.pages }, (_, i) => ({
        id: `page-${i + 1}-${crypto.randomUUID()}`,
        index: i + 1,
        rotation: 0
      }))
      setPages(initialPages)
    }
  }, [current, pages.length, result])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor)
  )

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (over && active.id !== over.id) {
      setPages((items) => {
        const oldIndex = items.findIndex(p => p.id === active.id)
        const newIndex = items.findIndex(p => p.id === over.id)
        const newItems = [...items]
        const [movedItem] = newItems.splice(oldIndex, 1)
        newItems.splice(newIndex, 0, movedItem)
        return newItems
      })
    }
  }

  function rotatePage(id: string) {
    setPages(prev => prev.map(p => p.id === id ? { ...p, rotation: (p.rotation + 90) % 360 } : p))
  }

  function duplicatePage(id: string) {
    setPages(prev => {
      const idx = prev.findIndex(p => p.id === id)
      if (idx === -1) return prev
      const newItems = [...prev]
      newItems.splice(idx + 1, 0, { ...prev[idx], id: `page-${prev[idx].index}-${crypto.randomUUID()}` })
      return newItems
    })
  }

  function removePage(id: string) {
    setPages(prev => prev.filter(p => p.id !== id))
  }

  async function processOrganize() {
    if (!current) return
    if (pages.length === 0) return toast.error('You must keep at least one page.')
    setWorking(true)
    try {
      const pageOrder = pages.map(p => ({ index: p.index - 1, rotation: p.rotation }))
      const output = await organizePdf(current, pageOrder)
      setResult(output)
      toast.success('PDF organized successfully!')
    } catch (e) {
      console.error(e)
      toast.error('Failed to organize PDF.')
    } finally {
      setWorking(false)
    }
  }

  if (result) {
    return (
      <div className="toolEmptyState">
        <div className="toolHero">
          <div style={{ background: 'var(--success)', color: 'white', width: 64, height: 64, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
            <Check size={32} />
          </div>
          <h2>Document Ready!</h2>
          <p>Your PDF has been successfully organized, rotated, and filtered.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32 }}>
            <button className="secondary" onClick={() => setResult(null)}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResult(null); setPages([]) }}>Start Over</button>
            <button className="primary" onClick={() => download(result.name, result.bytes)}>
              <Download size={18} style={{ marginRight: 8 }} /> Download PDF
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!current) {
    return (
      <div className="toolEmptyState">
        <div className="toolHero">
          <h2>Organize PDF</h2>
          <p>Sort, add and delete PDF pages. Drag and drop the page thumbnails to reorder.</p>
          <Upload />
        </div>
      </div>
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-scroll">
        <div className="viewerTop" style={{ marginBottom: 40 }}>
          <div style={{ minWidth: 0 }}>
            <span className="eyebrow">ACTIVE DOCUMENT</span>
            <h2 className="clamp-2">{current.name}</h2>
          </div>
          <span className="pageCount">{pages.length} PAGES</span>
        </div>
        
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={pages.map(p => p.id)} strategy={rectSortingStrategy}>
            <div className="organizeGrid">
              {pages.map(page => (
                <SortablePageItem 
                  key={page.id} 
                  page={page} 
                  file={current.file}
                  onRotate={rotatePage}
                  onDuplicate={duplicatePage}
                  onRemove={removePage}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
        
        <div style={{ display: 'flex', gap: 12, marginTop: 40, flexWrap: 'wrap', justifyContent: 'center' }}>
          <Upload compact />
          <button className="secondary" onClick={() => { setPages([]) }}>Clear file</button>
        </div>
      </div>

      <footer className="toolFooter">
        <div />
        <div className="footerActions">
          <button className="primary" onClick={processOrganize} disabled={working || pages.length === 0}>
            {working ? <LoaderCircle className="spin" /> : <ArrowLeftRight />}
            {working ? 'Applying changes…' : 'Organize PDF'}
          </button>
        </div>
      </footer>
    </div>
  )
}
