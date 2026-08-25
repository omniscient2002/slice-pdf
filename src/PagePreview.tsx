import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { FileWarning } from 'lucide-react'
import { getPdfJs } from './services/pdfJs'
import './page-preview.css'

interface PagePreviewProps { file: File; pageNumber: number; onClick?: (e: React.MouseEvent<HTMLCanvasElement>) => void }
const documents = new WeakMap<File, Promise<PDFDocumentProxy>>()

async function documentFor(file: File) {
  const cached = documents.get(file)
  if (cached) return cached
  const promise = getPdfJs().then(async (pdfjs) => {
    return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  })
  documents.set(file, promise)
  return promise
}

/** Renders a page into a canvas. One shared PDF.js document is kept for all thumbnails of a file. */
export function PagePreview({ file, pageNumber, onClick }: PagePreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setIsVisible(true)
        observer.disconnect()
      }
    }, { rootMargin: '300px' })
    if (containerRef.current) observer.observe(containerRef.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!isVisible) return
    let cancelled = false
    async function render() {
      try {
        setState('loading')
        const pdfPage = await (await documentFor(file)).getPage(pageNumber)
        const viewport = pdfPage.getViewport({ scale: 0.55 })
        const canvas = canvasRef.current; const context = canvas?.getContext('2d')
        if (!canvas || !context || cancelled) return
        const scale = Math.min(window.devicePixelRatio, 1.5)
        canvas.width = Math.ceil(viewport.width * scale); canvas.height = Math.ceil(viewport.height * scale)
        canvas.style.aspectRatio = `${viewport.width} / ${viewport.height}`
        await pdfPage.render({ canvas, canvasContext: context, viewport, transform: [scale, 0, 0, scale, 0, 0] }).promise
        if (!cancelled) setState('ready')
        pdfPage.cleanup()
      } catch { if (!cancelled) setState('error') }
    }
    void render()
    return () => { cancelled = true }
  }, [file, pageNumber, isVisible])

  return (
    <div ref={containerRef} style={{ width: '100%', height: '100%', minHeight: 120, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {isVisible && <canvas ref={canvasRef} onClick={onClick} className={`pageCanvas ${state === 'ready' ? 'visible' : ''}`} aria-label={`Preview of page ${pageNumber}`} />}
      {(state === 'loading' || state === 'idle') && <div className="skeleton pageLoading" style={{ width: '100%', height: '100%', aspectRatio: '1 / 1.414', borderRadius: 'var(--radius-sm)' }} aria-label="Loading page preview" />}
      {state === 'error' && <FileWarning className="pageError" aria-label="Could not render page preview" />}
    </div>
  )
}

/** Release the cached PDF document when the user removes it from the queue. */
export function forgetPreview(file: File) { documents.get(file)?.then((document) => document.cleanup()); documents.delete(file) }
