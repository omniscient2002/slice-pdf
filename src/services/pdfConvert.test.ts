import { describe, it, expect } from 'vitest'
import { convertDocument } from './pdfConvert'
import { PDFDocument } from 'pdf-lib'
import JSZip from 'jszip'
import * as XLSX from 'xlsx'
import * as mammoth from 'mammoth'
import { Document, Packer, Paragraph, TextRun } from 'docx'
import { createCanvas, Image as CanvasImage } from '@napi-rs/canvas'
import { getPdfJs } from './pdfJs'

const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const PPTX_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'

async function makePdfFile(pageCount: number, text: string, name = 'test.pdf'): Promise<File> {
  const pdf = await PDFDocument.create()
  for (let i = 0; i < pageCount; i++) {
    const page = pdf.addPage()
    page.drawText(`${text} ${i + 1}`, { x: 50, y: 50, size: 14 })
  }
  const bytes = await pdf.save()
  return new File([bytes as any], name, { type: 'application/pdf' })
}

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const pdfjs = await getPdfJs()
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(bytes) })
  const doc = await loadingTask.promise
  let text = ''
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const tc = await page.getTextContent()
      text += tc.items.map((it: any) => it.str).join(' ')
      page.cleanup()
    }
  } finally {
    await loadingTask.destroy()
  }
  return text
}

function decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes)
}

function jpegSize(bytes: Uint8Array): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new CanvasImage()
    img.onload = () => resolve({ width: img.width, height: img.height })
    img.onerror = (e: any) => reject(e)
    img.src = Buffer.from(bytes)
  })
}

describe('pdfConvert', () => {
  it('pdf_to_text produces a text file with extracted content', async () => {
    const file = await makePdfFile(1, 'Hello Conversion World')
    const [out] = await convertDocument(file, 'pdf_to_text')

    expect(out.type).toBe('text/plain')
    expect(out.name).toBe('test.txt')
    const text = decode(out.bytes)
    expect(text).toContain('Hello Conversion World 1')
  })

  it('pdf_to_word produces a valid DOCX containing the text', async () => {
    const file = await makePdfFile(1, 'Hello Conversion World')
    const [out] = await convertDocument(file, 'pdf_to_word')

    expect(out.name).toBe('test.docx')
    expect(out.type).toBe(DOCX_TYPE)

    const zip = await JSZip.loadAsync(out.bytes)
    const docXml = await zip.file('word/document.xml')!.async('string')
    expect(docXml).toContain('Hello')
    expect(docXml).toContain('Conversion')
  })

  it('word_to_pdf converts a real DOCX into a PDF with matching text', async () => {
    const doc = new Document({
      sections: [{ children: [new Paragraph({ children: [new TextRun('Hello from Word')] })] }]
    })
    const buf = await Packer.toBuffer(doc)
    const file = new File([buf as any], 'test.docx', { type: DOCX_TYPE })

    const [out] = await convertDocument(file, 'word_to_pdf')
    expect(out.name).toBe('test.pdf')

    const pdf = await PDFDocument.load(out.bytes)
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1)

    const text = await extractPdfText(out.bytes)
    expect(text).toContain('Hello from Word')
  })

  it('pdf_to_excel produces a valid XLSX with sheet data', async () => {
    const file = await makePdfFile(1, 'AlphaBeta')
    const [out] = await convertDocument(file, 'pdf_to_excel')

    expect(out.name).toBe('test.xlsx')
    expect(out.type).toBe(XLSX_TYPE)

    const wb = XLSX.read(out.bytes, { type: 'array' })
    expect(wb.SheetNames.length).toBe(1)
    const csv = XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]])
    expect(csv).toContain('Alpha')
  })

  it('excel_to_pdf converts a real XLSX into a PDF with matching text', async () => {
    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet([['Name', 'Age'], ['Alice', '30']])
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1')
    const arr = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
    const file = new File([arr], 'test.xlsx', { type: XLSX_TYPE })

    const [out] = await convertDocument(file, 'excel_to_pdf')
    expect(out.name).toBe('test.pdf')

    const pdf = await PDFDocument.load(out.bytes)
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1)

    const text = await extractPdfText(out.bytes)
    expect(text).toContain('Alice')
  })

  it('pdf_to_jpg renders every page to a valid JPEG image', async () => {
    const file = await makePdfFile(2, 'Page')
    const outs = await convertDocument(file, 'pdf_to_jpg')

    expect(outs.length).toBe(2)
    for (let i = 0; i < outs.length; i++) {
      const out = outs[i]
      expect(out.type).toBe('image/jpeg')
      expect(out.name).toBe(`test_page_${i + 1}.jpg`)

      // JPEG magic bytes FF D8 FF
      expect(out.bytes[0]).toBe(0xff)
      expect(out.bytes[1]).toBe(0xd8)
      expect(out.bytes[2]).toBe(0xff)
      expect(out.bytes.length).toBeGreaterThan(100)

      const size = await jpegSize(out.bytes)
      expect(size.width).toBeGreaterThan(0)
      expect(size.height).toBeGreaterThan(0)
    }
  })

  it('jpg_to_pdf converts a real JPEG into a correctly sized PDF', async () => {
    const canvas = createCanvas(120, 90)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, 120, 90)
    ctx.fillStyle = '#000000'
    ctx.fillRect(10, 10, 40, 40)
    const jpg = canvas.toBuffer('image/jpeg')
    const jpgBytes = Uint8Array.from(jpg)
    const file = new File([jpgBytes as unknown as BlobPart], 'photo.jpg', { type: 'image/jpeg' })

    const [out] = await convertDocument(file, 'jpg_to_pdf')
    expect(out.name).toBe('photo.pdf')

    const pdf = await PDFDocument.load(out.bytes)
    expect(pdf.getPageCount()).toBe(1)
    const page = pdf.getPages()[0]
    const { width, height } = page.getSize()
    expect(Math.round(width)).toBe(120)
    expect(Math.round(height)).toBe(90)
  })

  it('pdf_to_ppt produces a valid PPTX with slides and embedded media', async () => {
    const file = await makePdfFile(2, 'Slide')
    const [out] = await convertDocument(file, 'pdf_to_ppt')

    expect(out.name).toBe('test.pptx')
    expect(out.type).toBe(PPTX_TYPE)

    const zip = await JSZip.loadAsync(out.bytes)
    const names = Object.keys(zip.files)
    const slides = names.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    const media = names.filter(n => n.startsWith('ppt/media/'))
    expect(slides.length).toBe(2)
    expect(media.length).toBeGreaterThanOrEqual(2)
  })

  it('pdf_to_html produces escaped, structured HTML', async () => {
    const file = await makePdfFile(1, 'Hello <World> & Friends')
    const [out] = await convertDocument(file, 'pdf_to_html')

    expect(out.name).toBe('test.html')
    expect(out.type).toBe('text/html')

    const html = decode(out.bytes)
    expect(html).toContain('<!DOCTYPE html>')
    expect(html).toContain('<div class="page"')
    // Special characters must be escaped
    expect(html).toContain('&lt;World&gt;')
    expect(html).toContain('&amp;')
  })

  it('ppt_to_pdf converts a real PPTX into a PDF with the slide text', async () => {
    const PptxGenJS = (await import('pptxgenjs')).default
    const pptx = new PptxGenJS()
    const slide1 = pptx.addSlide()
    slide1.addText('Quarterly Review', { x: 1, y: 0.5, w: 8, h: 1, fontSize: 24, bold: true })
    slide1.addText('Revenue grew 20 percent', { x: 1, y: 2, w: 8, h: 1, fontSize: 18 })
    const slide2 = pptx.addSlide()
    slide2.addText('Second Slide Title', { x: 1, y: 0.5, w: 8, h: 1, fontSize: 24 })
    slide2.addText('Body text on slide two', { x: 1, y: 2, w: 8, h: 1 })

    const arr = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer
    const file = new File([arr], 'deck.pptx', { type: PPTX_TYPE })

    const [out] = await convertDocument(file, 'ppt_to_pdf')
    expect(out.name).toBe('deck.pdf')
    expect(out.type).toBe('application/pdf')

    const pdf = await PDFDocument.load(out.bytes)
    expect(pdf.getPageCount()).toBe(2)

    const text = await extractPdfText(out.bytes)
    expect(text).toContain('Quarterly Review')
    expect(text).toContain('Revenue grew')
    expect(text).toContain('Second Slide Title')
    expect(text).toContain('Body text on slide two')
  })
})
