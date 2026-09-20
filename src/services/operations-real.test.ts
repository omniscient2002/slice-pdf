import { describe, test, expect } from 'vitest'
import { PDFDocument, rgb, degrees, StandardFonts } from 'pdf-lib'
import { createCanvas } from '@napi-rs/canvas'
import { splitPdf, mergePdfs, organizePdf } from './pdfCore'
import { cropPdf } from './pdfCrop'
import { addWatermark, addPageNumbers } from './pdfFormat'
import { applyAnnotations } from './pdfEdit'
import { getPdfMetadata, setPdfMetadata } from './pdfMeta'
import { protectPdf, unlockPdf } from './pdfSecurity'
import { convertDocument } from './pdfConvert'
import { buildZip, uniqueName, dedupeName, isPdfBuffer } from './fileHelpers'
import { toWinAnsiSafe, wrapText } from './pdfText'
import type { PdfFile } from '../types'

async function makePdf(pages: number, opts: { rotateFirst?: boolean; text?: string } = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < pages; i++) {
    const page = pdf.addPage([595, 842])
    page.drawText(`${opts.text ?? 'Slice'} page ${i + 1}`, { x: 50, y: 800, size: 14, font, color: rgb(0, 0, 0) })
    if (i === 0 && opts.rotateFirst) page.setRotation(degrees(90))
  }
  return pdf.save()
}

async function makeImagePdf(): Promise<Uint8Array> {
  const canvas = createCanvas(300, 200)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 300, 200)
  ctx.fillStyle = '#000000'
  ctx.fillRect(20, 20, 260, 160)
  const png = new Uint8Array(canvas.toBuffer('image/png'))
  const pdf = await PDFDocument.create()
  const image = await pdf.embedPng(png)
  const page = pdf.addPage([300, 200])
  page.drawImage(image, { x: 0, y: 0, width: 300, height: 200 })
  return pdf.save()
}

function asFile(bytes: Uint8Array, name = 'real.pdf', pages?: number): PdfFile {
  return {
    id: crypto.randomUUID(),
    file: new File([bytes.buffer as ArrayBuffer], name, { type: 'application/pdf' }),
    name,
    pages: pages ?? 0,
    size: bytes.length,
    status: 'ready',
    bytes: bytes.buffer as ArrayBuffer,
    encrypted: false,
  }
}

describe('Real-PDF operations', () => {
  test('split uses the document page count, not the stale UI value', async () => {
    const bytes = await makePdf(5)
    const file = asFile(bytes, 'five.pdf', 99) // deliberately wrong
    const parts = await splitPdf(file, [2], undefined, new AbortController().signal)
    expect(parts).toHaveLength(2)
    const first = await PDFDocument.load(parts[0].bytes)
    const second = await PDFDocument.load(parts[1].bytes)
    expect(first.getPageCount()).toBe(2)
    expect(second.getPageCount()).toBe(3)
  })

  test('split leaves a PDF without split points as a single full copy', async () => {
    const bytes = await makePdf(4)
    const parts = await splitPdf(asFile(bytes, 'whole.pdf', 4), [], undefined, new AbortController().signal)
    expect(parts).toHaveLength(1)
    const doc = await PDFDocument.load(parts[0].bytes)
    expect(doc.getPageCount()).toBe(4)
  })

  test('merge preserves page rotation and page count', async () => {
    const rotated = await makePdf(2, { rotateFirst: true })
    const result = await mergePdfs([asFile(rotated), asFile(rotated)], { normalizeToA4: false })
    const doc = await PDFDocument.load(result.bytes)
    expect(doc.getPageCount()).toBe(4)
    expect(doc.getPage(0).getRotation().angle).toBe(90)
    expect(doc.getPage(2).getRotation().angle).toBe(90)
  })

  test('merge rejects an empty file list', async () => {
    await expect(mergePdfs([])).rejects.toThrow(/at least one/i)
  })

  test('organize rejects an empty selection instead of writing a blank PDF', async () => {
    const bytes = await makePdf(3)
    await expect(
      organizePdf(asFile(bytes), [], undefined, new AbortController().signal)
    ).rejects.toThrow(/at least one page/i)
  })

  test('merge combines image-based (scanned-like) PDFs', async () => {
    const image = await makeImagePdf()
    const result = await mergePdfs([asFile(image), asFile(image)])
    const doc = await PDFDocument.load(result.bytes)
    expect(doc.getPageCount()).toBe(2)
    expect(doc.getPage(0).getSize().width).toBeCloseTo(300, 0)
  })

  test('watermark with non-WinAnsi text does not throw and keeps all pages', async () => {
    const bytes = await makePdf(3)
    const result = await addWatermark(asFile(bytes), 'CONFIDENTIEL — 机密 🚫')
    const doc = await PDFDocument.load(result.bytes)
    expect(doc.getPageCount()).toBe(3)
  })

  test('watermark rejects text that sanitises to nothing', async () => {
    const bytes = await makePdf(1)
    await expect(addWatermark(asFile(bytes), '机密')).rejects.toThrow(/no characters/i)
  })

  test('page numbers stay valid', async () => {
    const bytes = await makePdf(4)
    const result = await addPageNumbers(asFile(bytes))
    const doc = await PDFDocument.load(result.bytes)
    expect(doc.getPageCount()).toBe(4)
  })

  test('text annotations with non-WinAnsi content do not abort the operation', async () => {
    const bytes = await makePdf(2)
    const result = await applyAnnotations(asFile(bytes), [
      { id: 'a1', pageIndex: 1, type: 'text', x: 40, y: 40, content: '修正 — café', color: '#000000', height: 14, scale: 1 },
    ])
    const doc = await PDFDocument.load(result.bytes)
    expect(doc.getPageCount()).toBe(2)
  })

  test('crop sets a CropBox smaller than the MediaBox', async () => {
    const bytes = await makePdf(2)
    const result = await cropPdf(asFile(bytes), {
      1: { topPercent: 0.1, bottomPercent: 0.1, leftPercent: 0.1, rightPercent: 0.1 },
    }, undefined, new AbortController().signal)
    const doc = await PDFDocument.load(result[0].bytes)
    const box = doc.getPage(0).getCropBox()
    expect(box.width).toBeLessThan(595)
    expect(box.height).toBeLessThan(842)
  })

  test('metadata can be set and then cleared', async () => {
    const bytes = await makePdf(1)
    const file = asFile(bytes)
    const set = await setPdfMetadata(file, {
      title: 'Hello', author: 'A', subject: 'S', keywords: 'a, b', creator: 'C', producer: 'P',
    }, undefined, new AbortController().signal)
    let doc = await PDFDocument.load(set[0].bytes)
    expect(doc.getTitle()).toBe('Hello')

    const cleared = await setPdfMetadata(asFile(set[0].bytes), {
      title: '', author: '', subject: '', keywords: '', creator: '', producer: '',
    }, undefined, new AbortController().signal)
    doc = await PDFDocument.load(cleared[0].bytes)
    expect(doc.getTitle() ?? '').toBe('')
    expect((doc.getKeywords() ?? '')).toBe('')
  })

  test('metadata reader returns the values that were written', async () => {
    const bytes = await makePdf(1)
    const set = await setPdfMetadata(asFile(bytes), {
      title: 'T', author: 'A', subject: 'S', keywords: 'k1, k2', creator: 'C', producer: 'P',
    }, undefined, new AbortController().signal)
    const meta = await getPdfMetadata(asFile(set[0].bytes))
    expect(meta.title).toBe('T')
    expect(meta.author).toBe('A')
    expect(meta.keywords).toContain('k1')
  })

  test('protect then unlock round-trips back to a readable PDF', async () => {
    const bytes = await makePdf(2)
    const encrypted = await protectPdf(asFile(bytes), 'secret123')
    expect(isPdfBuffer(encrypted.bytes)).toBe(true)

    // The protected file cannot be opened without the password.
    await expect(PDFDocument.load(encrypted.bytes)).rejects.toThrow()

    const decrypted = await unlockPdf(asFile(encrypted.bytes), 'secret123')
    const doc = await PDFDocument.load(decrypted.bytes)
    expect(doc.getPageCount()).toBe(2)
  })

  test('image conversion rejects unsupported image bytes with a clear message', async () => {
    const notAnImage = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00]) // "RIFF" (WebP)
    const file = asFile(notAnImage, 'photo.webp')
    await expect(convertDocument(file, 'jpg_to_pdf')).rejects.toThrow(/JPG and PNG/i)
  })
})

describe('Export helpers', () => {
  test('uniqueName never returns the same name twice', () => {
    const a = uniqueName('result.pdf')
    expect(a).not.toBe('result.pdf')
    expect(a.endsWith('.pdf')).toBe(true)
  })

  test('dedupeName keeps duplicate ZIP entries instead of dropping them', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    const zipBytes = await buildZip([
      { name: 'split_pages_1-2.pdf', bytes },
      { name: 'split_pages_1-2.pdf', bytes },
      { name: 'split_pages_1-2.pdf', bytes },
    ])
    const JSZip = (await import('jszip')).default
    const zip = await JSZip.loadAsync(zipBytes)
    expect(Object.keys(zip.files)).toHaveLength(3)
  })

  test('toWinAnsiSafe strips characters a standard font cannot encode', () => {
    expect(toWinAnsiSafe('café')).toBe('café')
    expect(toWinAnsiSafe('机密')).toBe('  ')
  })

  test('wrapText hard-breaks words longer than the line', () => {
    const font = { widthOfTextAtSize: (t: string) => t.length * 10 }
    const lines = wrapText(font, 'short aaaaaaaaaaaaaaaaaaaa', 10, 50)
    expect(lines.every((l) => l.length <= 5)).toBe(true)
    expect(lines.join('').replace(/ /g, '')).toContain('aaaaaaaaaaaaaaaaaaaa')
  })
})
