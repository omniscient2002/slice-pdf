import * as Comlink from 'comlink'
import { getPdfJs } from './pdfJs'
import type { ProcessedOutput } from '../types'

export type CompressionLevel = 'lossless' | 'recommended' | 'strong' | 'extreme'

export interface CompressPayload {
  id: string
  name: string
  pages: number
  bytes: Uint8Array
  size: number
}

/** Keeps OffscreenCanvas allocation safe on low-memory devices. */
const MAX_CANVAS_PIXELS = 4096 * 4096
/** A reduction below this is treated as "no meaningful improvement". */
const MIN_IMPROVEMENT = 0.03
/** If the image pass gained less than this, try rasterising image-only scans. */
const RASTER_FALLBACK_GAIN = 0.08
/** If a recompressed image is not at least this much smaller, keep the original. */
const IMAGE_KEEP_THRESHOLD = 0.97

interface StrategyParams {
  /** JPEG quality used when re-encoding embedded images. */
  imageQuality: number
  /** Longest edge (px) an embedded image is allowed to keep. */
  maxDimension: number
  /** Full-page rasterisation scale (1 = 72 dpi). */
  rasterScale: number
  /** Full-page rasterisation JPEG quality. */
  rasterQuality: number
}

const STRATEGY: Record<Exclude<CompressionLevel, 'lossless'>, StrategyParams> = {
  recommended: { imageQuality: 0.78, maxDimension: 2200, rasterScale: 2.0, rasterQuality: 0.72 },
  strong: { imageQuality: 0.6, maxDimension: 1600, rasterScale: 1.5, rasterQuality: 0.6 },
  extreme: { imageQuality: 0.42, maxDimension: 1200, rasterScale: 1.1, rasterQuality: 0.45 },
}

interface ImageAnalysis {
  imageCount: number
  imageBytes: number
  dctCount: number
  maxDimension: number
  imageHeavy: boolean
}

interface Candidate {
  bytes: Uint8Array
  strategy: string
  imageCount: number
}

/**
 * pdf.js defaults to a DOM canvas factory that calls `document.createElement`,
 * which does not exist inside a Web Worker. This factory uses OffscreenCanvas so
 * pdf.js can render (and therefore validate) entirely off the main thread.
 */
class OffscreenCanvasFactory {
  // pdf.js constructs this with { ownerDocument, enableHWA }; both are irrelevant here.
  constructor(_options?: unknown) {}
  create(width: number, height: number) {
    const canvas = new OffscreenCanvas(Math.max(1, width), Math.max(1, height))
    return { canvas, context: canvas.getContext('2d') }
  }
  reset(entry: { canvas: OffscreenCanvas }, width: number, height: number) {
    entry.canvas.width = Math.max(1, width)
    entry.canvas.height = Math.max(1, height)
  }
  destroy(entry: { canvas: OffscreenCanvas | null }) {
    if (entry.canvas) {
      entry.canvas.width = 0
      entry.canvas.height = 0
    }
    entry.canvas = null
  }
}

async function loadWorkerPdf(bytes: Uint8Array): Promise<any> {
  const pdfjs = await getPdfJs()
  return pdfjs.getDocument({ data: new Uint8Array(bytes), CanvasFactory: OffscreenCanvasFactory }).promise
}

function outputFor(item: CompressPayload, bytes: Uint8Array, strategy: string, imageCount: number): ProcessedOutput[] {
  const improved = bytes.byteLength <= item.size * (1 - MIN_IMPROVEMENT)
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
    originalSize: item.size,
    strategy: improved ? strategy : 'none',
    imageCount: improved ? imageCount : 0,
  }]
}

async function isEncrypted(bytes: Uint8Array): Promise<boolean> {
  const { PDFDocument } = await import('pdf-lib')
  try {
    await PDFDocument.load(bytes, { ignoreEncryption: false })
    return false
  } catch (e) {
    const msg = String((e as Error)?.message ?? '').toLowerCase()
    return msg.includes('encrypt') || msg.includes('password')
  }
}

/** Structural (lossless) rebuild. Tries object streams on and off and keeps the smaller. */
async function losslessResave(item: CompressPayload): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib')
  const a = await PDFDocument.load(item.bytes, { ignoreEncryption: false })
  const withStreams = await a.save({ useObjectStreams: true })
  try {
    const b = await PDFDocument.load(item.bytes, { ignoreEncryption: false })
    const withoutStreams = await b.save({ useObjectStreams: false })
    return withoutStreams.length < withStreams.length ? withoutStreams : withStreams
  } catch {
    return withStreams
  }
}

/** Inspect embedded image XObjects to decide how to compress. */
async function analyzeImages(bytes: Uint8Array): Promise<ImageAnalysis> {
  const { PDFDocument, PDFRawStream, PDFName, PDFNumber } = await import('pdf-lib')
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: false })
  let imageCount = 0
  let imageBytes = 0
  let dctCount = 0
  let maxDimension = 0

  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue
    const dict = obj.dict
    if (String(dict.lookup(PDFName.of('Subtype'))) !== '/Image') continue
    if (String(dict.lookup(PDFName.of('ImageMask'))) === 'true') continue

    imageCount += 1
    imageBytes += obj.getContentsSize()

    const width = dict.lookup(PDFName.of('Width'))
    const height = dict.lookup(PDFName.of('Height'))
    const w = width instanceof PDFNumber ? width.asNumber() : 0
    const h = height instanceof PDFNumber ? height.asNumber() : 0
    maxDimension = Math.max(maxDimension, w, h)

    if (String(dict.lookup(PDFName.of('Filter'))) === '/DCTDecode') dctCount += 1
  }

  return {
    imageCount,
    imageBytes,
    dctCount,
    maxDimension,
    imageHeavy: bytes.length > 0 && imageBytes / bytes.length >= 0.35,
  }
}

/** Decode a JPEG, downsample it and re-encode at the target quality. */
async function reencodeJpeg(
  contents: Uint8Array,
  quality: number,
  maxDimension: number
): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') return null
  const blob = new Blob([contents.slice().buffer as ArrayBuffer], { type: 'image/jpeg' })
  const bitmap = await createImageBitmap(blob)
  try {
    const sourceW = bitmap.width
    const sourceH = bitmap.height
    if (!sourceW || !sourceH) return null
    const scale = Math.min(1, maxDimension / Math.max(sourceW, sourceH))
    const width = Math.max(1, Math.round(sourceW * scale))
    const height = Math.max(1, Math.round(sourceH * scale))
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0, width, height)
    const out = await canvas.convertToBlob({ type: 'image/jpeg', quality })
    return { bytes: new Uint8Array(await out.arrayBuffer()), width, height }
  } finally {
    bitmap.close?.()
  }
}

/**
 * Recompress the JPEG images embedded inside the PDF in place. This preserves the
 * page content, text layer, vectors and OCR data — only the images shrink.
 */
async function recompressEmbeddedImages(
  item: CompressPayload,
  params: StrategyParams,
  progress?: (value: number) => void
): Promise<Candidate | null> {
  const { PDFDocument, PDFRawStream, PDFName, PDFNumber } = await import('pdf-lib')
  const doc = await PDFDocument.load(item.bytes, { ignoreEncryption: false })
  const context = doc.context

  const targets: { ref: any; stream: any }[] = []
  for (const [ref, obj] of context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue
    const dict = obj.dict
    if (String(dict.lookup(PDFName.of('Subtype'))) !== '/Image') continue
    if (String(dict.lookup(PDFName.of('ImageMask'))) === 'true') continue
    if (String(dict.lookup(PDFName.of('Filter'))) !== '/DCTDecode') continue
    targets.push({ ref, stream: obj })
  }
  if (targets.length === 0) return null

  let recompressed = 0
  for (let i = 0; i < targets.length; i++) {
    const { ref, stream } = targets[i]
    try {
      const contents: Uint8Array = stream.contents
      const out = await reencodeJpeg(contents, params.imageQuality, params.maxDimension)
      // Only replace when it is a genuine win; otherwise keep the original image.
      if (out && out.bytes.length < contents.length * IMAGE_KEEP_THRESHOLD) {
        const dict = stream.dict.clone(context)
        dict.set(PDFName.of('Width'), PDFNumber.of(out.width))
        dict.set(PDFName.of('Height'), PDFNumber.of(out.height))
        dict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'))
        // createImageBitmap decodes to RGB, so the re-encoded JPEG is DeviceRGB.
        dict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'))
        dict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8))
        dict.delete(PDFName.of('DecodeParms'))
        dict.delete(PDFName.of('Decode'))
        context.assign(ref, PDFRawStream.of(dict, out.bytes))
        recompressed += 1
      }
    } catch (e) {
      // Unsupported image (e.g. CMYK JPEG that createImageBitmap cannot decode).
      console.warn('Skipping embedded image recompression', e)
    }
    progress?.(0.05 + 0.85 * ((i + 1) / targets.length))
  }

  if (recompressed === 0) return null
  const bytes = await doc.save({ useObjectStreams: true })
  return { bytes, strategy: 'image-recompression', imageCount: recompressed }
}

/** Full-page rasterisation. Lossy: drops text/vector/OCR layers. */
async function rasterizePdf(
  item: CompressPayload,
  params: StrategyParams,
  progress?: (value: number) => void
): Promise<Uint8Array> {
  // loadWorkerPdf hands pdf.js a private copy, because getDocument transfers
  // (detaches) the ArrayBuffer it is given; otherwise item.bytes becomes detached
  // and can no longer be returned or used as a fallback.
  const pdf = await loadWorkerPdf(item.bytes)
  const { PDFDocument } = await import('pdf-lib')
  const newPdf = await PDFDocument.create()
  const source = await PDFDocument.load(item.bytes, { ignoreEncryption: false }).catch(() => null)

  for (let i = 1; i <= pdf.numPages; i++) {
    try {
      const page = await pdf.getPage(i)
      const viewport = page.getViewport({ scale: params.rasterScale })
      if (viewport.width * viewport.height > MAX_CANVAS_PIXELS) {
        throw new Error('Page too large to rasterize')
      }
      const canvas = new OffscreenCanvas(viewport.width, viewport.height)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas context unavailable')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvasContext: ctx as any, viewport, canvas: canvas as any }).promise
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: params.rasterQuality })
      const img = await newPdf.embedJpg(await blob.arrayBuffer())
      const original = page.getViewport({ scale: 1.0 })
      const newPage = newPdf.addPage([original.width, original.height])
      newPage.drawImage(img, { x: 0, y: 0, width: original.width, height: original.height })
      page.cleanup()
    } catch (pageErr) {
      // Per-page fallback: copy the original page so one bad page doesn't kill the job.
      if (source) {
        const [copied] = await newPdf.copyPages(source, [i - 1])
        newPdf.addPage(copied)
      } else {
        throw pageErr
      }
    }
    progress?.(0.05 + 0.9 * (i / pdf.numPages))
  }

  return newPdf.save({ useObjectStreams: true })
}

/** True when pages contain a meaningful amount of real text (OCR layer, digital text). */
async function hasTextLayer(bytes: Uint8Array): Promise<boolean> {
  try {
    const pdf = await loadWorkerPdf(bytes)
    const sample = Math.min(pdf.numPages, 3)
    let chars = 0
    for (let i = 1; i <= sample; i++) {
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      chars += content.items.reduce((n: number, item: any) => n + (item.str ? String(item.str).trim().length : 0), 0)
      page.cleanup()
    }
    return chars > 120
  } catch {
    // If we cannot tell, assume there is text and avoid destructive rasterisation.
    return true
  }
}

/** Validate structure + that pages still render. */
async function validatePdf(bytes: Uint8Array, expectedPages: number): Promise<boolean> {
  const { PDFDocument } = await import('pdf-lib')
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: false })
    if (expectedPages > 0 && doc.getPageCount() !== expectedPages) {
      console.error('[validate] page count mismatch', doc.getPageCount(), '!=', expectedPages)
      return false
    }
  } catch (e) {
    console.error('[validate] pdf-lib load failed', e)
    return false
  }

  if (typeof OffscreenCanvas === 'undefined') return true
  try {
    const pdf = await loadWorkerPdf(bytes)
    const sample = Math.min(pdf.numPages, 2)
    for (let i = 1; i <= sample; i++) {
      const page = await pdf.getPage(i)
      const viewport = page.getViewport({ scale: 0.25 })
      const canvas = new OffscreenCanvas(Math.max(1, Math.ceil(viewport.width)), Math.max(1, Math.ceil(viewport.height)))
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        page.cleanup()
        return true
      }
      await page.render({ canvasContext: ctx as any, viewport, canvas: canvas as any }).promise
      page.cleanup()
    }
    return true
  } catch (e) {
    console.error('[validate] render failed', e)
    return false
  }
}

function smallest(candidates: Candidate[]): Candidate | null {
  if (candidates.length === 0) return null
  return candidates.reduce((min, c) => (c.bytes.length < min.bytes.length ? c : min))
}

export async function compressPdfWorker(
  item: CompressPayload,
  level: CompressionLevel,
  progress?: (value: number) => void
): Promise<ProcessedOutput[]> {
  if (await isEncrypted(item.bytes)) {
    throw new Error('This PDF is password-protected. Unlock it with the Protect tool before compressing.')
  }

  const candidates: Candidate[] = []
  const push = (c: Candidate | null) => {
    if (c && c.bytes && c.bytes.length > 0) candidates.push(c)
  }

  // 1. Lossless structural rebuild — always applicable and safe.
  try {
    push({ bytes: await losslessResave(item), strategy: 'lossless', imageCount: 0 })
  } catch (e) {
    console.error('Lossless rebuild failed', e)
  }

  if (level !== 'lossless') {
    const params = STRATEGY[level]

    let analysis: ImageAnalysis | null = null
    try {
      analysis = await analyzeImages(item.bytes)
    } catch (e) {
      console.error('Image analysis failed', e)
    }

    // 2. Recompress embedded JPEGs in place — the primary win for scans, and it
    //    preserves the text/OCR layer unlike full-page rasterisation.
    try {
      push(await recompressEmbeddedImages(item, params, progress))
    } catch (e) {
      console.error('Embedded image recompression failed', e)
    }

    // 3. If that was not enough, rasterise image-only scans (no text layer to lose).
    const best = smallest(candidates)
    const gain = best ? 1 - best.bytes.length / item.size : 0
    if (analysis?.imageHeavy && gain < RASTER_FALLBACK_GAIN) {
      const texty = await hasTextLayer(item.bytes)
      if (!texty) {
        try {
          const rasterized = await rasterizePdf(item, params, progress)
          push({ bytes: rasterized, strategy: 'rasterized', imageCount: analysis.imageCount })
        } catch (e) {
          console.error('Rasterisation failed', e)
        }
      }
    }
  }

  // Pick the smallest candidate that is genuinely smaller and still valid.
  candidates.sort((a, b) => a.bytes.length - b.bytes.length)
  for (const candidate of candidates) {
    if (candidate.bytes.length < item.size && (await validatePdf(candidate.bytes, item.pages))) {
      return outputFor(item, candidate.bytes, candidate.strategy, candidate.imageCount)
    }
  }

  return outputFor(item, item.bytes, 'none', 0)
}

// Only register the RPC endpoint when this module really is a worker. It is
// also imported directly — to run the compression inline where Web Workers do
// not exist, and to exercise it in tests — and `Comlink.expose` reaches for
// `self.addEventListener`, which is not there in either of those cases.
if (
  typeof self !== 'undefined' &&
  typeof (self as unknown as { addEventListener?: unknown }).addEventListener === 'function' &&
  typeof (globalThis as { document?: unknown }).document === 'undefined'
) {
  Comlink.expose({ compressPdfWorker })
}
