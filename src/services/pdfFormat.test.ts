import { describe, it, expect } from 'vitest'
import { addWatermark, addPageNumbers } from './pdfFormat'
import { PDFDocument } from 'pdf-lib'
import { getPdfJs } from './pdfJs'

function makeItem(bytes: Uint8Array, name = 'doc.pdf') {
  return {
    id: '1',
    name,
    pages: 1,
    size: bytes.length,
    status: 'ready' as const,
    file: new File([bytes as any], name, { type: 'application/pdf' }),
    bytes,
  }
}

async function extractText(bytes: Uint8Array): Promise<string> {
  const pdfjs = await getPdfJs()
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(bytes) })
  const doc = await loadingTask.promise
  let text = ''
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      text += (await page.getTextContent()).items.map((it: any) => it.str).join(' ')
      page.cleanup()
    }
  } finally {
    await loadingTask.destroy()
  }
  return text
}

describe('pdfFormat', () => {
  it('addWatermark draws the watermark text on every page', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage()
    pdf.addPage()
    const bytes = await pdf.save()

    const out = await addWatermark(makeItem(bytes, 'doc.pdf'), 'CONFIDENTIAL')
    expect(out.name).toBe('watermarked_doc.pdf')

    const result = await PDFDocument.load(out.bytes)
    expect(result.getPageCount()).toBe(2)

    const text = await extractText(out.bytes)
    expect(text).toContain('CONFIDENTIAL')
  })

  it('addPageNumbers inserts "Page X of Y" on each page', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage()
    pdf.addPage()
    pdf.addPage()
    const bytes = await pdf.save()

    const out = await addPageNumbers(makeItem(bytes, 'doc.pdf'))
    expect(out.name).toBe('numbered_doc.pdf')

    const result = await PDFDocument.load(out.bytes)
    expect(result.getPageCount()).toBe(3)

    const text = await extractText(out.bytes)
    expect(text).toContain('Page 1 of 3')
    expect(text).toContain('Page 2 of 3')
    expect(text).toContain('Page 3 of 3')
  })
})
