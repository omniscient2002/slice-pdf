import {
  PDFDocument, PDFName, RotationTypes, StandardFonts, decodePDFRawStream, rgb,
  type PDFArray, type PDFRawStream,
} from 'pdf-lib'
import { createCanvas } from '@napi-rs/canvas'
import type { PdfFile } from './types'
import type { FlowItem } from './services/flowTypes'

/**
 * Real PDFs for flow tests.
 *
 * A flow engine is a chain of rewrites, and every bug that matters in one is a
 * composition bug: the right number of pages from the right source after three
 * stages. Mocking the services would hide exactly that, so these fixtures build
 * genuine PDF bytes with pdf-lib and let the real services read them back.
 *
 * Each page is stamped with its own number so a test can prove *which* pages
 * ended up where, not merely how many.
 */

export interface SampleSpec {
  name: string
  pages?: number
  /** Override the page width in points (default A4). */
  width?: number
  height?: number
  /** Rotate every page by this many degrees, to make /Rotate observable. */
  rotate?: number
  /** Stamp the given text on page 1 only. */
  title?: string
  /** Embed an incompressible-ish raster on each page, for compression tests. */
  withImage?: boolean
  /** Approximate image megapixels per page. Larger = slower, better ratios. */
  imagePixels?: number
  /** Attach an AcroForm text field on page 1, for flatten tests. */
  withFormField?: boolean
  /** Set an XMP/Info title, for metadata tests. */
  metaTitle?: string
  metaAuthor?: string
}

function asBytes(data: Uint8Array): Uint8Array {
  // pdf-lib's `save()` returns a Uint8Array that may be a view onto a larger
  // buffer. Every test that compares bytes needs an exactly-sized copy.
  return new Uint8Array(data)
}

/** Inflate a content stream into latin1 text, via pdf-lib's stream decoder. */
function decodeStream(raw: unknown): string {
  try {
    const decoded = decodePDFRawStream(raw as PDFRawStream).decode()
    return typeof decoded === 'string' ? decoded : new TextDecoder('latin1').decode(decoded)
  } catch {
    return ''
  }
}

/**
 * Every text run in a content stream, in either of the two forms PDF uses:
 * `(literal) Tj` and `<hex> Tj`. pdf-lib writes hex, most scanners write
 * literals, and a service in the middle of a flow may have rewritten the page
 * either way — so both have to be readable.
 */
function textRuns(stream: string): string[] {
  const runs: string[] = []
  for (const match of stream.matchAll(/<([0-9A-Fa-f\s]*)>\s*Tj|\(((?:[^()\\]|\\.)*)\)\s*Tj/g)) {
    if (match[2] !== undefined) {
      runs.push(match[2].replace(/\\(\d{3})/g, (_, oct: string) => String.fromCharCode(parseInt(oct, 8))))
      continue
    }
    const hex = (match[1] ?? '').replace(/\s+/g, '')
    let text = ''
    for (let i = 0; i + 1 < hex.length; i += 2) text += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16))
    runs.push(text)
  }
  return runs
}

/** A PNG of deterministic noise — compresses to far less than its pixel count. */
async function noisePng(pixels: number, seed: number): Promise<Uint8Array> {
  const side = Math.max(8, Math.round(Math.sqrt(pixels)))
  const canvas = createCanvas(side, side)
  const ctx = canvas.getContext('2d')
  const img = ctx.createImageData(side, side)
  let state = seed * 2654435761 % 4294967296
  for (let i = 0; i < img.data.length; i += 4) {
    state = (state * 1664525 + 1013904223) % 4294967296
    img.data[i] = state % 256
    img.data[i + 1] = (state >> 8) % 256
    img.data[i + 2] = (state >> 16) % 256
    img.data[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  const buffer = canvas.toBuffer('image/png')
  return new Uint8Array(buffer)
}

/** Build a real, page-numbered PDF from a spec. */
export async function makeSamplePdf(spec: SampleSpec): Promise<Uint8Array> {
  const pageCount = Math.max(1, spec.pages ?? 1)
  const width = spec.width ?? 595
  const height = spec.height ?? 842

  const doc = await PDFDocument.create()
  doc.setProducer('slice-pdf-test')
  doc.setCreator('slice-pdf-test')
  if (spec.metaTitle) doc.setTitle(spec.metaTitle)
  if (spec.metaAuthor) doc.setAuthor(spec.metaAuthor)
  if (spec.metaTitle || spec.metaAuthor) doc.setModificationDate(new Date(0))

  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)

  let image: Awaited<ReturnType<typeof noisePng>> | null = null
  if (spec.withImage) image = await noisePng(spec.imagePixels ?? 600_000, spec.pages ?? 1)

  const form = spec.withFormField ? doc.getForm() : null

  for (let i = 0; i < pageCount; i += 1) {
    const page = doc.addPage([width, height])
    if (spec.rotate) page.setRotation({ type: RotationTypes.Degrees, angle: spec.rotate as 0 | 90 | 180 | 270 })

    page.drawText(`${spec.name} page ${i + 1}`, {
      x: 40,
      y: height - 60,
      size: 22,
      font: bold,
      color: rgb(0.1, 0.1, 0.12),
    })
    page.drawText('The quick brown fox jumps over the lazy dog.', {
      x: 40,
      y: height - 90,
      size: 12,
      font,
      color: rgb(0.3, 0.3, 0.3),
    })

    if (image) {
      const embedded = await doc.embedPng(image)
      page.drawImage(embedded, {
        x: 20,
        y: 20,
        width: width - 40,
        height: Math.min(height - 140, (height - 40) * 0.6),
      })
    }

    if (form && i === 0) {
      const field = form.createTextField(`field.${i}`)
      field.setText('seeded value')
      field.addToPage(page, { x: 40, y: height - 140, width: 180, height: 20 })
    }
  }

  return asBytes(await doc.save())
}

/** Wrap sample bytes in the `PdfFile` shape the app's services expect. */
export function toPdfFile(bytes: Uint8Array, name: string, pages = 1): PdfFile {
  const file = new File([new Uint8Array(bytes)], name, { type: 'application/pdf' })
  return {
    id: `fx-${name.replace(/\.pdf$/i, '')}`,
    name,
    pages,
    size: bytes.byteLength,
    status: 'ready',
    bytes,
    file,
  }
}

/** Build a `PdfFile` straight from a spec. */
export async function makeSampleFile(spec: SampleSpec): Promise<PdfFile> {
  const bytes = await makeSamplePdf(spec)
  return toPdfFile(bytes, spec.name.endsWith('.pdf') ? spec.name : `${spec.name}.pdf`, spec.pages ?? 1)
}

/** Build many `PdfFile`s at once. */
export async function makeSampleFiles(specs: SampleSpec[]): Promise<PdfFile[]> {
  return Promise.all(specs.map((spec) => makeSampleFile(spec)))
}

/** Read the real page count back out of PDF bytes, for assertions. */
export async function pageCountOf(bytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(bytes as Uint8Array, { ignoreEncryption: true })
  return doc.getPageCount()
}

/**
 * The text drawn on each page, so a test can prove page *identity* survived a
 * chain rather than merely its count.
 *
 * Fixtures stamp `"<name> page <n>"` on every page, so this reads that back out
 * of the content stream and a split test can assert "these are pages 3 and 4 of
 * alpha", not just "there are two of them".
 */
export async function pageLabels(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes as Uint8Array, { ignoreEncryption: true })
  return doc.getPages().map((page) => {
    const contents = page.node.get(PDFName.of('Contents')) as PDFArray | undefined
    const streams = contents?.asArray() ?? (contents ? [contents] : [])

    for (const ref of streams) {
      let decoded = ''
      try {
        const raw = doc.context.lookup(ref)
        // `getContents()` hands back the *compressed* bytes, so always go
        // through the stream decoder rather than reading the raw buffer.
        const source = raw ? decodeStream(raw) : ''
        decoded = typeof source === 'string' ? source : ''
      } catch {
        continue
      }
      if (!decoded) continue
      const label = textRuns(decoded).find((t) => t.includes(' page '))
      if (label) return label
    }
    return ''
  })
}

/** Labels joined, for terse assertions: `'alpha page 1|alpha page 2'`. */
export async function labelSummary(bytes: Uint8Array): Promise<string> {
  return (await pageLabels(bytes)).join('|')
}

/** Convert `PdfFile`s into the flow engine's own item type. */
export async function filesToItems(files: PdfFile[]): Promise<FlowItem[]> {
  const items: FlowItem[] = []
  for (const file of files) {
    const bytes = new Uint8Array(file.bytes ?? (await file.file.arrayBuffer()))
    items.push({
      id: file.id,
      originId: file.id,
      originName: file.name,
      parentIds: [],
      ancestors: [],
      depth: 0,
      name: file.name,
      bytes,
      pages: await pageCountOf(bytes),
      type: 'application/pdf',
      encrypted: !!file.encrypted,
      flags: {},
    })
  }
  return items
}

/** Make one item per spec, ready to feed a flow. */
export async function itemsFor(specs: SampleSpec[]): Promise<FlowItem[]> {
  return filesToItems(await makeSampleFiles(specs))
}
