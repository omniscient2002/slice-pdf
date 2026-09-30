import { describe, it, expect } from 'vitest'
import { toWinAnsiSafe, hasUnsupportedGlyphs } from './pdfText'
import { repairPdf } from './pdfRepair'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import type { PdfFile } from '../types'

async function pdfFile(name: string, pages: number): Promise<PdfFile> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([300, 300])
    p.drawText(`page ${i + 1}`, { x: 20, y: 150, size: 12, font })
  }
  const bytes = await doc.save()
  return {
    id: 'test-file',
    name,
    size: bytes.length,
    status: 'ready',
    pages,
    file: new File([bytes as BlobPart], name, { type: 'application/pdf' })
  } as unknown as PdfFile
}

describe('toWinAnsiSafe / hasUnsupportedGlyphs', () => {
  it('leaves Latin text untouched', () => {
    expect(toWinAnsiSafe('CONFIDENTIAL DRAFT 123')).toBe('CONFIDENTIAL DRAFT 123')
    expect(hasUnsupportedGlyphs('CONFIDENTIAL DRAFT 123')).toBe(false)
  })

  it('flags scripts the standard PDF font cannot draw', () => {
    // CJK, Arabic, Devanagari and emoji are all outside WinAnsi.
    expect(hasUnsupportedGlyphs('机密')).toBe(true)
    expect(hasUnsupportedGlyphs('مرحبا')).toBe(true)
    expect(hasUnsupportedGlyphs('नमस्ते')).toBe(true)
    expect(hasUnsupportedGlyphs('📄')).toBe(true)
  })

  it('flags a mixed string even though the Latin part is fine', () => {
    expect(hasUnsupportedGlyphs('CONFIDENTIAL 机密')).toBe(true)
  })

  it('replaces unsupported characters with spaces rather than throwing', () => {
    expect(toWinAnsiSafe('机密')).toBe('  ')
  })
})

describe('repairPdf', () => {
  it('produces a valid output and reports no warnings when nothing is lost', async () => {
    const file = await pdfFile('good.pdf', 3)
    const [out] = await repairPdf(file)
    expect(out.name).toBe('good_repaired.pdf')
    expect(out.fileId).toBe(file.id)
    expect(out.warnings ?? []).toHaveLength(0)

    // The repaired bytes must actually be re-openable.
    const reparsed = await PDFDocument.load(out.bytes)
    expect(reparsed.getPageCount()).toBe(3)
  })

  it('keeps the page count of an intact document', async () => {
    const file = await pdfFile('intact.pdf', 5)
    const [out] = await repairPdf(file)
    const reparsed = await PDFDocument.load(out.bytes)
    expect(reparsed.getPageCount()).toBe(5)
  })
})
