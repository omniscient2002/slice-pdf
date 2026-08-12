import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { FileWarning, LoaderCircle } from 'lucide-react'
import './page-preview.css'

interface PagePreviewProps { file: File; pageNumber: number }
const documents = new WeakMap<File, Promise<PDFDocumentProxy>>()

async function documentFor(file: File) {
  const cached = documents.get(file)
  if (cached) return cached
  const promise = import('pdfjs-dist/legacy/build/pdf.mjs').then(async (pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString()
    return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  })
  documents.set(file, promise)
  return promise
}

/** Renders a page into a canvas. One shared PDF.js document is kept for all thumbnails of a file. */
export function PagePreview({ file, pageNumber }: PagePreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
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
  }, [file, pageNumber])
  return <><canvas ref={canvasRef} className={`pageCanvas ${state === 'ready' ? 'visible' : ''}`} aria-label={`Preview of page ${pageNumber}`} />{state === 'loading' && <LoaderCircle className="spin pageLoading" aria-label="Loading page preview" />}{state === 'error' && <FileWarning className="pageError" aria-label="Could not render page preview" />}</>
}

/** Release the cached PDF document when the user removes it from the queue. */
export function forgetPreview(file: File) { documents.get(file)?.then((document) => document.cleanup()); documents.delete(file) }
