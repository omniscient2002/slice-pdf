import { describe, it, expect } from 'vitest'
import { splitPdf, mergePdfs } from './pdfCore'
import { PDFDocument } from 'pdf-lib'

describe('pdfCore', () => {
  it('splitPdf splits document correctly', async () => {
    const pdf = await PDFDocument.create()
    const p1 = pdf.addPage()
    p1.drawText('test', { x: 0, y: 0 })
    const p2 = pdf.addPage()
    p2.drawText('test', { x: 0, y: 0 })
    const p3 = pdf.addPage()
    p3.drawText('test', { x: 0, y: 0 })
    const bytes = await pdf.save()

    const item: any = {
      id: 'doc1',
      name: 'doc1.pdf',
      pages: 3,
      bytes: bytes,
      file: new File([bytes as any], 'doc1.pdf', { type: 'application/pdf' })
    }

    // Split at page 2 (so page 1 and 2 in part 1, page 3 in part 2)
    const result = await splitPdf(item, [2])
    expect(result.length).toBe(2)
    expect(result[0].name).toBe('doc1_pages_1-2.pdf')
    expect(result[1].name).toBe('doc1_pages_3-3.pdf')

    const out1 = await PDFDocument.load(result[0].bytes)
    const out2 = await PDFDocument.load(result[1].bytes)
    expect(out1.getPageCount()).toBe(2)
    expect(out2.getPageCount()).toBe(1)
  })

  it('mergePdfs merges documents correctly (preserving sizes)', async () => {
    const pdf1 = await PDFDocument.create()
    const p1 = pdf1.addPage()
    p1.drawText('test', { x: 0, y: 0 })
    const bytes1 = await pdf1.save()

    const pdf2 = await PDFDocument.create()
    const p2a = pdf2.addPage()
    p2a.drawText('test', { x: 0, y: 0 })
    const p2b = pdf2.addPage()
    p2b.drawText('test', { x: 0, y: 0 })
    const bytes2 = await pdf2.save()

    const item1: any = {
      id: 'doc1',
      name: 'doc1.pdf',
      bytes: bytes1,
      file: new File([bytes1 as any], 'doc1.pdf', { type: 'application/pdf' })
    }
    const item2: any = {
      id: 'doc2',
      name: 'doc2.pdf',
      bytes: bytes2,
      file: new File([bytes2 as any], 'doc2.pdf', { type: 'application/pdf' })
    }

    const result = await mergePdfs([item1, item2])
    expect(result.name).toBe('merged_2_files.pdf')

    const out = await PDFDocument.load(result.bytes)
    expect(out.getPageCount()).toBe(3)
  })

  it('mergePdfs normalizes to A4 when requested', async () => {
    const inPdf = await PDFDocument.create()
    const p1 = inPdf.addPage([200, 300])
    p1.drawText('test', { x: 0, y: 0 })
    const bytes = await inPdf.save()

    const item: any = {
      id: 'd1',
      name: 'd1.pdf',
      bytes: bytes,
      file: new File([bytes as any], 'd1.pdf', { type: 'application/pdf' })
    }

    const result = await mergePdfs([item], { normalizeToA4: true })
    const out = await PDFDocument.load(result.bytes)
    const page = out.getPages()[0]
    const { width, height } = page.getSize()
    expect(Math.round(width)).toBe(595)
    expect(Math.round(height)).toBe(842)
  })

  it('splitPdf sanitizes invalid/duplicate/out-of-range split points', async () => {
    const pdf = await PDFDocument.create()
    for (let i = 0; i < 5; i++) pdf.addPage()
    const bytes = await pdf.save()

    const item: any = {
      id: 'doc1',
      name: 'doc1.pdf',
      pages: 5,
      bytes: bytes,
      file: new File([bytes as any], 'doc1.pdf', { type: 'application/pdf' })
    }

    // 0, >= pages, duplicates, and unsorted points should be ignored/sanitized.
    const result = await splitPdf(item, [0, 5, 3, 3, 2])
    expect(result.length).toBe(3) // splits at 2 and 3 -> 3 parts
    const out1 = await PDFDocument.load(result[0].bytes)
    const out2 = await PDFDocument.load(result[1].bytes)
    const out3 = await PDFDocument.load(result[2].bytes)
    expect(out1.getPageCount()).toBe(2)
    expect(out2.getPageCount()).toBe(1)
    expect(out3.getPageCount()).toBe(2)
  })
})
