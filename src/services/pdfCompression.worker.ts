import * as Comlink from 'comlink'
import { getPdfJs } from './pdfJs'
import type { ProcessedOutput } from '../types'

export type CompressionLevel = 'low' | 'medium' | 'high'

export interface CompressPayload {
  id: string
  name: string
  pages: number
  bytes: Uint8Array
  size: number
}

const MAX_CANVAS_PIXELS = 4096 * 4096 // ~16 megapixels; keeps OffscreenCanvas creation safe

function outputFor(item: CompressPayload, bytes: Uint8Array): ProcessedOutput[] {
  const improved = bytes.byteLength < item.size
  // Always return a fresh copy of the original bytes when no improvement was made.
  // Reusing the input buffer directly can become undeliverable over the worker
  // boundary (its backing ArrayBuffer may be transferred/detached), which surfaces
  // as a Comlink "Unserializable return value" error.
  const finalBytes = improved ? bytes : new Uint8Array(item.bytes)
  return [{
    id: crypto.randomUUID(),
    fileId: item.id,
    name: `${item.name.replace(/\.pdf$/i, '')}_compressed.pdf`,
    bytes: finalBytes,
    noImprovement: !improved,
    originalSize: item.size
  }]
}

async function losslessResave(item: CompressPayload): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib')
  const source = await PDFDocument.load(item.bytes, { ignoreEncryption: true })
  return source.save()
}

async function rasterizePdf(
  item: CompressPayload,
  level: CompressionLevel,
  progress?: (value: number) => void
): Promise<Uint8Array> {
  const pdfjs = await getPdfJs()
  // pdfjs.getDocument transfers (detaches) the ArrayBuffer it is given, so hand
  // it a private copy. Otherwise item.bytes becomes detached and can no longer be
  // returned (Comlink raises "Unserializable return value") or used as a fallback.
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(item.bytes) }).promise
  const { PDFDocument } = await import('pdf-lib')
  const newPdf = await PDFDocument.create()

  // Keep a pdf-lib copy of the source so individual pages can be copied if rendering fails
  const source = await PDFDocument.load(item.bytes, { ignoreEncryption: true }).catch(() => null)

  const scale = level === 'medium' ? 1.5 : 1.0
  const quality = level === 'medium' ? 0.6 : 0.3

  for (let i = 1; i <= pdf.numPages; i++) {
    try {
      const page = await pdf.getPage(i)
      const viewport = page.getViewport({ scale })

      // Avoid canvas allocation failures on very large pages
      if (viewport.width * viewport.height > MAX_CANVAS_PIXELS) {
        throw new Error('Page too large to rasterize')
      }

      const canvas = new OffscreenCanvas(viewport.width, viewport.height)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas context unavailable')

      await page.render({ canvasContext: ctx as any, viewport, canvas: canvas as any }).promise

      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality })
      const arrayBuffer = await blob.arrayBuffer()
      const imgElement = await newPdf.embedJpg(arrayBuffer)

      const originalViewport = page.getViewport({ scale: 1.0 })
      const newPage = newPdf.addPage([originalViewport.width, originalViewport.height])

      newPage.drawImage(imgElement, {
        x: 0,
        y: 0,
        width: originalViewport.width,
        height: originalViewport.height
      })

      page.cleanup()
    } catch (pageErr) {
      // Per-page fallback: copy the original page if possible so one bad page doesn't kill the job
      if (source) {
        try {
          const [copied] = await newPdf.copyPages(source, [i - 1])
          newPdf.addPage(copied)
        } catch {
          throw pageErr
        }
      } else {
        throw pageErr
      }
    }

    progress?.(i / pdf.numPages)
  }

  return newPdf.save()
}

async function tryCompress(
  item: CompressPayload,
  level: CompressionLevel,
  progress?: (value: number) => void
): Promise<ProcessedOutput[]> {
  if (level === 'low') {
    const bytes = await losslessResave(item)
    progress?.(1)
    return outputFor(item, bytes)
  }

  const bytes = await rasterizePdf(item, level, progress)
  return outputFor(item, bytes)
}

async function compressPdfWorker(
  item: CompressPayload,
  level: CompressionLevel,
  progress?: (value: number) => void
): Promise<ProcessedOutput[]> {
  try {
    return await tryCompress(item, level, progress)
  } catch (e) {
    // Tier 2 fallback: lossless re-save with best-effort parsing
    try {
      const bytes = await losslessResave(item)
      return outputFor(item, bytes)
    } catch {
      // Tier 3 fallback: return the original file rather than failing
      return outputFor(item, item.bytes)
    }
  }
}

Comlink.expose({ compressPdfWorker })
