import { useState, useEffect, useRef, useCallback, useReducer } from 'react'
import { Download, ArrowLeftRight, RotateCw, Copy, Trash2, Undo2 } from 'lucide-react'
import type { ProcessedOutput } from '../../types'
import { toast } from 'sonner'
import { organizePdf } from '../../services/pdfCore'
import { download } from '../../services/fileHelpers'
import { usePdfStore } from '../../store'
import { EmptyState } from '../common/EmptyState'
import { SuccessScreen } from '../common/SuccessScreen'
import { ToolFooter } from '../common/ToolFooter'
import { Upload } from '../Upload'
import { PagePreview } from '../../PagePreview'
import { DndContext, closestCenter, DragEndEvent } from '@dnd-kit/core'
import { SortableContext, useSortable, rectSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useDndSensors } from '../../hooks/useDndSensors'

interface PageData {
  id: string
  index: number // original 1-indexed
  rotation: number // 0, 90, 180, 270
}

function pagesEqual(a: PageData[], b: PageData[]) {
  if (a.length !== b.length) return false
  return a.every((p, i) => p.id === b[i].id && p.index === b[i].index && p.rotation === b[i].rotation)
}

function SortablePageItem({ 
  page, 
  file, 
  onRotate, 
  onDuplicate, 
  onRemove, 
  position 
}: { 
  page: PageData, 
  file: File, 
  onRotate: (id: string) => void,
  onDuplicate: (id: string) => void,
  onRemove: (id: string) => void,
  position: number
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
      <small>PAGE {position}</small>
    </div>
  )
}

export function OrganizeView() {
  const files = usePdfStore(s => s.files)
  const activeId = usePdfStore(s => s.activeId)
  const reset = usePdfStore(s => s.reset)
  const continueToken = usePdfStore(s => s.continueToken)
  const setTool = usePdfStore(s => s.setTool)
  const [working, setWorking] = useState(false)
  const [progress, setProgress] = useState<number | undefined>(undefined)
  const [result, setResult] = useState<ProcessedOutput | null>(null)
  // A carried-in result replaces whatever this view was showing: the
  // success screen describes the file that was just produced, not the one
  // now in the workspace. Matters most when carrying into this same tool,
  // where the router sees no path change and nothing else would reset.
  useEffect(() => { setResult(null) }, [continueToken])
  const abortControllerRef = useRef<AbortController | null>(null)
  
  const current = files.find((file) => file.id === activeId)
  
  const [pages, setPages] = useState<PageData[]>([])

  const [history, setHistory] = useState<PageData[][]>([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const pagesRef = useRef(pages)
  const historyIndexRef = useRef(historyIndex)

  const setPagesWithHistory = useCallback((action: PageData[] | ((prev: PageData[]) => PageData[])) => {
    const prev = pagesRef.current
    const next = typeof action === 'function' ? action(prev) : action
    if (pagesEqual(prev, next)) return

    pagesRef.current = next
    const oldIndex = historyIndexRef.current
    historyIndexRef.current = oldIndex + 1
    setPages(next)
    setHistory(h => [...h.slice(0, oldIndex + 1), prev])
    setHistoryIndex(oldIndex + 1)
  }, [])

  const handleUndo = () => {
    const idx = historyIndexRef.current
    if (idx >= 0) {
      const target = history[idx]
      pagesRef.current = target
      historyIndexRef.current = idx - 1
      setPages(target)
      setHistoryIndex(idx - 1)
      setHistory(h => h.slice(0, idx + 1))
    }
  }
  
  useEffect(() => {
    if (current && pages.length === 0 && !result && history.length === 0) {
      const initialPages = Array.from({ length: current.pages }, (_, i) => ({
        id: `page-${i + 1}-${crypto.randomUUID()}`,
        index: i + 1,
        rotation: 0
      }))
      setPages(initialPages)
      pagesRef.current = initialPages
      historyIndexRef.current = -1
    }
  }, [current, pages.length, result, history.length])

  const sensors = useDndSensors()

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (over && active.id !== over.id) {
      setPagesWithHistory((items) => {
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
    setPagesWithHistory(prev => prev.map(p => p.id === id ? { ...p, rotation: (p.rotation + 90) % 360 } : p))
  }

  function duplicatePage(id: string) {
    setPagesWithHistory(prev => {
      const idx = prev.findIndex(p => p.id === id)
      if (idx === -1) return prev
      const newItems = [...prev]
      newItems.splice(idx + 1, 0, { ...prev[idx], id: `page-${prev[idx].index}-${crypto.randomUUID()}` })
      return newItems
    })
  }

  function removePage(id: string) {
    setPagesWithHistory(prev => prev.filter(p => p.id !== id))
  }

  async function processOrganize() {
    if (!current) return
    if (pages.length === 0) return toast.error('You must keep at least one page.')
    setWorking(true)
    try {
      abortControllerRef.current = new AbortController()
      const pageOrder = pages.map(p => ({ index: p.index - 1, rotation: p.rotation }))
      const output = await organizePdf(current, pageOrder, setProgress, abortControllerRef.current.signal)
      setResult(output)
    } catch (e: any) {
      if (e.message !== 'Aborted') {
        console.error(e)
        toast.error('Failed to organize PDF.')
      } else {
        toast.message('Organize cancelled.')
      }
    } finally {
      setWorking(false)
      setProgress(undefined)
      abortControllerRef.current = null
    }
  }

  if (result) {
    return (
      <SuccessScreen
        outputs={result ? [result] : []}
        title="Document Ready!"
        description="Your PDF has been successfully organized, rotated, and filtered."
        actions={
          <>
            <button className="secondary" onClick={() => setResult(null)}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResult(null); setPages([]); pagesRef.current = []; historyIndexRef.current = -1; reset() }}>Start Over</button>
            <button className="primary" onClick={() => download(result.name, result.bytes)}>
              <Download size={18} style={{ marginRight: 8 }} /> Download PDF
            </button>
          </>
        }
      />
    )
  }

  if (!current) {
    return (
      <EmptyState 
        title="Organize PDF"
        description="Sort, add and delete PDF pages. Drag and drop the page thumbnails to reorder."
      />
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-scroll">
        <div className="viewerTop" style={{ marginBottom: 'var(--space-10)' }}>
          <div style={{ minWidth: 0 }}>
            <span className="eyebrow">ACTIVE DOCUMENT</span>
            <h2 className="clamp-2">{current.name}</h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <button 
              className="iconButton" 
              onClick={handleUndo} 
              disabled={historyIndex < 0}
              aria-label="Undo last action"
              title="Undo last action"
            >
              <Undo2 size={18} />
            </button>
            <span className="pageCount">{pages.length} PAGES</span>
          </div>
        </div>
        
        <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
          <SortableContext items={pages.map(p => p.id)} strategy={rectSortingStrategy}>
            <div className="organizeGrid">
              {pages.map((page, position) => (
<SortablePageItem 
                  key={page.id} 
                  position={position + 1}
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
        
        <div className="merge-actions">
          <Upload compact />
          <button className="secondary" onClick={() => { setPages([]); setHistory([]); setHistoryIndex(-1); pagesRef.current = []; historyIndexRef.current = -1 }}>Clear file</button>
        </div>
      </div>

      <ToolFooter 
        onClear={() => { setPages([]); setHistory([]); setHistoryIndex(-1); pagesRef.current = []; historyIndexRef.current = -1 }}
        onProcess={processOrganize}
        isProcessing={working}
        processLabel={progress !== undefined ? `Organizing... ${Math.round(progress * 100)}%` : "Organize PDF"}
        processIcon={<ArrowLeftRight size={18} />}
        processDisabled={pages.length === 0}
        progress={progress}
        onCancel={() => abortControllerRef.current?.abort()}
      />
    </div>
  )
}
