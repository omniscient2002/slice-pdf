import type { PdfFile, ProcessedOutput } from '../types'
import { getPdfJs } from './pdfJs'
export type ConversionType = 
  | 'pdf_to_word' | 'word_to_pdf' 
  | 'pdf_to_excel' | 'excel_to_pdf'
  | 'pdf_to_ppt' | 'ppt_to_pdf'
  | 'pdf_to_jpg' | 'jpg_to_pdf'
  | 'pdf_to_html' | 'pdf_to_text'


async function getArrayBuffer(file: PdfFile | File): Promise<ArrayBuffer | Uint8Array> {
  if ('bytes' in file && typeof file.bytes !== 'function' && file.bytes) return file.bytes
  if (file instanceof File) return await file.arrayBuffer()
  return await file.file.arrayBuffer()
}

export async function convertDocument(
  file: PdfFile | File, 
  type: ConversionType, 
  progress?: (val: number) => void,
  signal?: AbortSignal
): Promise<ProcessedOutput[]> {
  const actualFile = file instanceof File ? file : file.file
  const fileName = actualFile.name.replace(/\.[^/.]+$/, '')

  switch (type) {
    case 'pdf_to_text':
      return [await pdfToText(file, fileName, progress, signal)]
    case 'pdf_to_jpg':
      return await pdfToImages(file, fileName, progress, signal)
    case 'jpg_to_pdf':
      return [await imageToPdf(file, fileName, signal)]
    case 'pdf_to_word':
      return [await pdfToWord(file, fileName, progress, signal)]
    case 'word_to_pdf':
      return [await wordToPdf(file, fileName, progress, signal)]
    case 'pdf_to_excel':
      return [await pdfToExcel(file, fileName, progress, signal)]
    case 'excel_to_pdf':
      return [await excelToPdf(file, fileName, progress, signal)]
    case 'pdf_to_ppt':
      return [await pdfToPpt(file, fileName, progress, signal)]
    case 'pdf_to_html':
      return [await pdfToHtml(file, fileName, progress, signal)]
    default:
      throw new Error(`Conversion type ${type} not yet implemented`)
  }
}

// ---------------------------------------------------------
// PDF -> Text
// ---------------------------------------------------------
async function pdfToText(file: PdfFile | File, baseName: string, progress?: (v: number) => void, signal?: AbortSignal): Promise<ProcessedOutput> {
  const pdfjsLib = await getPdfJs()
  const arrayBuffer = await getArrayBuffer(file)
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  let fullText = ''
  
  for (let i = 1; i <= pdf.numPages; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const page = await pdf.getPage(i)
    const textContent = await page.getTextContent()
    const pageText = textContent.items.map((item: any) => item.str).join(' ')
    fullText += pageText + '\n\n'
    if (progress) progress(i / pdf.numPages)
  }

  const bytes = new TextEncoder().encode(fullText)
  return { id: crypto.randomUUID(), name: `${baseName}.txt`, bytes, type: 'text/plain' }
}

// ---------------------------------------------------------
// PDF -> Images (JPG)
// ---------------------------------------------------------
async function pdfToImages(file: PdfFile | File, baseName: string, progress?: (v: number) => void, signal?: AbortSignal): Promise<ProcessedOutput[]> {
  const pdfjsLib = await getPdfJs()
  const arrayBuffer = await getArrayBuffer(file)
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  const outputs: ProcessedOutput[] = []
  
  for (let i = 1; i <= pdf.numPages; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const page = await pdf.getPage(i)
    const viewport = page.getViewport({ scale: 2.0 }) // High res
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    canvas.width = viewport.width
    canvas.height = viewport.height
    
    // Fill white background
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    
    await page.render({ canvasContext: ctx, viewport, canvas }).promise
    
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.9))
    if (blob) {
      const bytes = new Uint8Array(await blob.arrayBuffer())
      outputs.push({
        id: crypto.randomUUID(),
        name: `${baseName}_page_${i}.jpg`,
        bytes,
        type: 'image/jpeg'
      })
    }
    if (progress) progress(i / pdf.numPages)
  }
  return outputs
}

// ---------------------------------------------------------
// Image -> PDF
// ---------------------------------------------------------
async function imageToPdf(file: PdfFile | File, baseName: string, signal?: AbortSignal): Promise<ProcessedOutput> {
  const { PDFDocument } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  const arrayBuffer = await getArrayBuffer(file)
  if (signal?.aborted) throw new Error('Aborted')
  let image
  const isJpeg = file instanceof File ? file.type === 'image/jpeg' : file.file.type === 'image/jpeg'
  if (isJpeg) {
    image = await pdf.embedJpg(arrayBuffer)
  } else {
    image = await pdf.embedPng(arrayBuffer)
  }
  
  const page = pdf.addPage([image.width, image.height])
  page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
  
  return {
    id: crypto.randomUUID(),
    name: `${baseName}.pdf`,
    bytes: await pdf.save(),
    type: 'application/pdf'
  }
}

// ---------------------------------------------------------
// PDF -> Word
// ---------------------------------------------------------
async function pdfToWord(file: PdfFile | File, baseName: string, progress?: (v: number) => void, signal?: AbortSignal): Promise<ProcessedOutput> {
  const pdfjsLib = await getPdfJs()
  const { Document, Paragraph, TextRun, Packer } = await import('docx')
  const arrayBuffer = await getArrayBuffer(file)
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  const paragraphs: any[] = []
  
  for (let i = 1; i <= pdf.numPages; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const page = await pdf.getPage(i)
    const textContent = await page.getTextContent()
    
    let currentY: number | null = null
    let currentLine: string[] = []
    
    for (const item of textContent.items as any[]) {
      const y = Math.round(item.transform[5])
      if (currentY === null) currentY = y
      if (Math.abs(y - currentY) > 5) {
        paragraphs.push(new Paragraph({ children: [new TextRun(currentLine.join(' '))] }))
        currentLine = []
        currentY = y
      }
      currentLine.push(item.str)
    }
    if (currentLine.length > 0) {
      paragraphs.push(new Paragraph({ children: [new TextRun(currentLine.join(' '))] }))
    }
    
    if (i < pdf.numPages) {
      paragraphs.push(new Paragraph({ pageBreakBefore: true }))
    }
    if (progress) progress(i / pdf.numPages)
  }
  
  const doc = new Document({ sections: [{ children: paragraphs }] })
  const blob = await Packer.toBlob(doc)
  
  return {
    id: crypto.randomUUID(),
    name: `${baseName}.docx`,
    bytes: new Uint8Array(await blob.arrayBuffer()),
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  }
}

// ---------------------------------------------------------
// Word -> PDF
// ---------------------------------------------------------
async function wordToPdf(file: PdfFile | File, baseName: string, progress?: (v: number) => void, signal?: AbortSignal): Promise<ProcessedOutput> {
  const mammoth = await import('mammoth')
  const { PDFDocument, StandardFonts } = await import('pdf-lib')
  const arrayBuffer = await getArrayBuffer(file)
  const result = await mammoth.extractRawText({ arrayBuffer: (arrayBuffer instanceof Uint8Array ? arrayBuffer.buffer : arrayBuffer) as ArrayBuffer })
  const text = result.value

  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const margin = 50
  const size = 11
  const lineHeight = size * 1.4
  const pageWidth = 595.28
  const pageHeight = 841.89

  const paragraphs = text.split(/\r?\n/).filter(p => p.trim().length > 0)
  let page = pdf.addPage([pageWidth, pageHeight])
  let y = pageHeight - margin

  for (let i = 0; i < paragraphs.length; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const para = paragraphs[i]
    const words = para.split(/\s+/)
    let line = ''

    for (const word of words) {
      const test = line ? `${line} ${word}` : word
      const testWidth = font.widthOfTextAtSize(test, size)
      if (testWidth > pageWidth - margin * 2 && line) {
        if (y - lineHeight < margin) {
          page = pdf.addPage([pageWidth, pageHeight])
          y = pageHeight - margin
        }
        page.drawText(line, { x: margin, y, size, font })
        y -= lineHeight
        line = word
      } else {
        line = test
      }
    }

    if (line) {
      if (y - lineHeight < margin) {
        page = pdf.addPage([pageWidth, pageHeight])
        y = pageHeight - margin
      }
      page.drawText(line, { x: margin, y, size, font })
      y -= lineHeight
    }

    // Paragraph spacing
    y -= lineHeight * 0.5
    if (progress) progress((i + 1) / paragraphs.length)
  }

  return {
    id: crypto.randomUUID(),
    name: `${baseName}.pdf`,
    bytes: await pdf.save(),
    type: 'application/pdf'
  }
}

// ---------------------------------------------------------
// PDF -> Excel
// ---------------------------------------------------------
async function pdfToExcel(file: PdfFile | File, baseName: string, progress?: (v: number) => void, signal?: AbortSignal): Promise<ProcessedOutput> {
  const pdfjsLib = await getPdfJs()
  const XLSX = await import('xlsx')
  const arrayBuffer = await getArrayBuffer(file)
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  
  const wb = XLSX.utils.book_new()
  
  for (let i = 1; i <= pdf.numPages; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const page = await pdf.getPage(i)
    const textContent = await page.getTextContent()
    
    const rowsMap = new Map<number, any[]>()
    for (const item of textContent.items as any[]) {
      const y = Math.round(item.transform[5] / 10) * 10
      if (!rowsMap.has(y)) rowsMap.set(y, [])
      rowsMap.get(y)!.push({ str: item.str, x: item.transform[4] })
    }
    
    const sortedY = Array.from(rowsMap.keys()).sort((a, b) => b - a)
    const aoa: any[][] = []
    
    for (const y of sortedY) {
      const rowItems = rowsMap.get(y)!.sort((a, b) => a.x - b.x)
      aoa.push(rowItems.map(it => it.str))
    }
    
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    XLSX.utils.book_append_sheet(wb, ws, `Page ${i}`)
    if (progress) progress(i / pdf.numPages)
  }
  
  const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  return {
    id: crypto.randomUUID(),
    name: `${baseName}.xlsx`,
    bytes: new Uint8Array(excelBuffer),
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  }
}

// ---------------------------------------------------------
// Excel -> PDF
// ---------------------------------------------------------
async function excelToPdf(file: PdfFile | File, baseName: string, progress?: (v: number) => void, signal?: AbortSignal): Promise<ProcessedOutput> {
  const XLSX = await import('xlsx')
  const { PDFDocument, StandardFonts } = await import('pdf-lib')
  const arrayBuffer = await getArrayBuffer(file)
  const wb = XLSX.read(arrayBuffer, { type: 'array' })

  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const margin = 40
  const size = 8
  const lineHeight = size * 1.4
  const pageWidth = 595.28
  const pageHeight = 841.89

  for (let i = 0; i < wb.SheetNames.length; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const sheetName = wb.SheetNames[i]
    const ws = wb.Sheets[sheetName]
    const csv = XLSX.utils.sheet_to_csv(ws)
    const rows = csv.split(/\r?\n/).filter(r => r.trim().length > 0)

    let page = pdf.addPage([pageWidth, pageHeight])
    let y = pageHeight - margin

    for (const row of rows) {
      const chunks: string[] = []
      let remaining = row
      while (remaining.length > 0) {
        let chunk = remaining
        while (font.widthOfTextAtSize(chunk, size) > pageWidth - margin * 2 && chunk.length > 1) {
          chunk = chunk.slice(0, -1)
        }
        chunks.push(chunk)
        remaining = remaining.slice(chunk.length)
      }

      for (const chunk of chunks) {
        if (y - lineHeight < margin) {
          page = pdf.addPage([pageWidth, pageHeight])
          y = pageHeight - margin
        }
        page.drawText(chunk, { x: margin, y, size, font })
        y -= lineHeight
      }
    }

    if (progress) progress((i + 1) / wb.SheetNames.length)
  }

  return {
    id: crypto.randomUUID(),
    name: `${baseName}.pdf`,
    bytes: await pdf.save(),
    type: 'application/pdf'
  }
}

// ---------------------------------------------------------
// PDF -> PPT
// ---------------------------------------------------------
async function pdfToPpt(file: PdfFile | File, baseName: string, progress?: (v: number) => void, signal?: AbortSignal): Promise<ProcessedOutput> {
  const pdfjsLib = await getPdfJs()
  const PptxGenJS = (await import('pptxgenjs')).default
  const arrayBuffer = await getArrayBuffer(file)
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  const pptx = new PptxGenJS()
  
  for (let i = 1; i <= pdf.numPages; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const page = await pdf.getPage(i)
    const viewport = page.getViewport({ scale: 1.5 })
    
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport, canvas }).promise
    
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8)
    const slide = pptx.addSlide()
    slide.background = { data: dataUrl }
    
    if (progress) progress(i / pdf.numPages)
  }
  
  const blob = await pptx.write({ outputType: 'blob' }) as Blob
  return {
    id: crypto.randomUUID(),
    name: `${baseName}.pptx`,
    bytes: new Uint8Array(await blob.arrayBuffer()),
    type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  }
}

// ---------------------------------------------------------
// PDF -> HTML
// ---------------------------------------------------------
function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

async function pdfToHtml(file: PdfFile | File, baseName: string, progress?: (v: number) => void, signal?: AbortSignal): Promise<ProcessedOutput> {
  const pdfjsLib = await getPdfJs()
  const arrayBuffer = await getArrayBuffer(file)
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  
  const escapedTitle = escapeHtml(baseName)
  let html = `<!DOCTYPE html><html><head><title>${escapedTitle}</title><style>
    body { background: #f0f0f0; margin: 0; padding: 20px; font-family: sans-serif; }
    .page { background: white; margin: 0 auto 20px; position: relative; box-shadow: 0 4px 8px rgba(0,0,0,0.1); }
    .text-layer { position: absolute; left: 0; top: 0; right: 0; bottom: 0; overflow: hidden; }
    .text-layer > span { position: absolute; white-space: pre; transform-origin: 0% 0%; }
  </style></head><body>`
  
  for (let i = 1; i <= pdf.numPages; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const page = await pdf.getPage(i)
    const viewport = page.getViewport({ scale: 1.0 })
    const textContent = await page.getTextContent()
    
    html += `<div class="page" style="width:${viewport.width}px; height:${viewport.height}px;">`
    html += `<div class="text-layer">`
    
    for (const item of textContent.items as any[]) {
      const transform = item.transform
      const x = transform[4]
      const y = viewport.height - transform[5] - transform[0]
      const fontSize = transform[0]
      html += `<span style="left:${x}px; top:${y}px; font-size:${fontSize}px; font-family:${escapeHtml(item.fontName)}">${escapeHtml(item.str)}</span>`
    }
    
    html += `</div></div>`
    if (progress) progress(i / pdf.numPages)
  }
  
  html += `</body></html>`
  
  return {
    id: crypto.randomUUID(),
    name: `${baseName}.html`,
    bytes: new TextEncoder().encode(html),
    type: 'text/html'
  }
}

