import type { PdfFile, ProcessedOutput } from '../types'
import { getPdfJs } from './pdfJs'
import { toWinAnsiSafe, wrapText } from './pdfText'
export type ConversionType = 
  | 'pdf_to_word' | 'word_to_pdf' 
  | 'pdf_to_excel' | 'excel_to_pdf'
  | 'pdf_to_ppt' | 'ppt_to_pdf'
  | 'pdf_to_jpg' | 'jpg_to_pdf'
  | 'pdf_to_html' | 'pdf_to_text'


// Guard against out-of-memory crashes when rasterising very large pages.
const MAX_CANVAS_PIXELS = 4096 * 4096

async function getArrayBuffer(file: PdfFile | File): Promise<ArrayBuffer | Uint8Array> {
  if ('bytes' in file && typeof file.bytes !== 'function' && file.bytes) {
    const b = file.bytes
    // Return a private copy: pdf.js transfers (detaches) the buffer it is given,
    // so passing the stored bytes directly would corrupt the caller's file.
    return b instanceof ArrayBuffer ? b.slice(0) : new Uint8Array(b)
  }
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
    case 'ppt_to_pdf':
      return [await pptToPdf(file, fileName, progress, signal)]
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
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer })
  const pdf = await loadingTask.promise
  let fullText = ''
  
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      if (signal?.aborted) throw new Error('Aborted')
      const page = await pdf.getPage(i)
      try {
        const textContent = await page.getTextContent()
        const pageText = textContent.items.map((item: any) => item.str).join(' ')
        fullText += pageText + '\n\n'
      } finally {
        page.cleanup()
      }
      if (progress) progress(i / pdf.numPages)
    }
  } finally {
    await loadingTask.destroy()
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
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer })
  const pdf = await loadingTask.promise
  const outputs: ProcessedOutput[] = []
  
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      if (signal?.aborted) throw new Error('Aborted')
      const page = await pdf.getPage(i)
      // Cap the raster size so very large pages cannot exhaust memory.
      const base = page.getViewport({ scale: 1 })
      const maxScale = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, base.width * base.height))
      const viewport = page.getViewport({ scale: Math.max(0.5, Math.min(2.0, maxScale)) })
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Could not create a canvas for rendering.')
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      
      // Fill white background
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      
      try {
        await page.render({ canvasContext: ctx, viewport, canvas }).promise
      } finally {
        page.cleanup()
      }
      
      let blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.9))
      let ext = 'jpg'
      if (!blob) {
        blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/png'))
        ext = 'png'
      }
      if (!blob) throw new Error(`Could not encode page ${i} as an image.`)
      const bytes = new Uint8Array(await blob.arrayBuffer())
      outputs.push({
        id: crypto.randomUUID(),
        name: `${baseName}_page_${i}.${ext}`,
        bytes,
        type: blob.type
      })
      if (progress) progress(i / pdf.numPages)
    }
  } finally {
    await loadingTask.destroy()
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
  // Detect the real format from the file's magic bytes rather than trusting the
  // MIME type: image/* can arrive as WebP/GIF/BMP, which pdf-lib cannot embed.
  const view = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer)
  const isJpeg = view.length >= 3 && view[0] === 0xff && view[1] === 0xd8 && view[2] === 0xff
  const isPng = view.length >= 8 && view[0] === 0x89 && view[1] === 0x50 && view[2] === 0x4e && view[3] === 0x47
  if (!isJpeg && !isPng) {
    throw new Error('Only JPG and PNG images can be converted to PDF.')
  }
  const image = isJpeg ? await pdf.embedJpg(arrayBuffer) : await pdf.embedPng(arrayBuffer)
  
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
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer })
  const pdf = await loadingTask.promise
  const paragraphs: any[] = []
  
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      if (signal?.aborted) throw new Error('Aborted')
      const page = await pdf.getPage(i)
      try {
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
      } finally {
        page.cleanup()
      }
      
      if (i < pdf.numPages) {
        paragraphs.push(new Paragraph({ pageBreakBefore: true }))
      }
      if (progress) progress(i / pdf.numPages)
    }
  } finally {
    await loadingTask.destroy()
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
  // Standard fonts only support WinAnsi; sanitise once so no line can throw.
  const text = toWinAnsiSafe(result.value)

  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const margin = 50
  const size = 11
  const lineHeight = size * 1.4
  const pageWidth = 595.28
  const pageHeight = 841.89
  const maxWidth = pageWidth - margin * 2

  const paragraphs = text.split(/\r?\n/).filter(p => p.trim().length > 0)
  let page = pdf.addPage([pageWidth, pageHeight])
  let y = pageHeight - margin

  for (let i = 0; i < paragraphs.length; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const lines = wrapText(font, paragraphs[i], size, maxWidth)
    for (const line of lines) {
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
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer })
  const pdf = await loadingTask.promise
  
  const wb = XLSX.utils.book_new()
  
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      if (signal?.aborted) throw new Error('Aborted')
      const page = await pdf.getPage(i)
      try {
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
      } finally {
        page.cleanup()
      }
      if (progress) progress(i / pdf.numPages)
    }
  } finally {
    await loadingTask.destroy()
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
    const maxWidth = pageWidth - margin * 2

    for (const row of rows) {
      // wrapText handles long cell content in linear time instead of shrinking
      // the string one character at a time (which was O(n²) per row).
      const lines = wrapText(font, toWinAnsiSafe(row), size, maxWidth)

      for (const line of lines) {
        if (y - lineHeight < margin) {
          page = pdf.addPage([pageWidth, pageHeight])
          y = pageHeight - margin
        }
        page.drawText(line, { x: margin, y, size, font })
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
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer })
  const pdf = await loadingTask.promise
  const pptx = new PptxGenJS()
  
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      if (signal?.aborted) throw new Error('Aborted')
      const page = await pdf.getPage(i)
      const viewport = page.getViewport({ scale: 1.5 })
      
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width
      canvas.height = viewport.height
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height)
      try {
        await page.render({ canvasContext: ctx, viewport, canvas }).promise
      } finally {
        page.cleanup()
      }
      
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8)
      const slide = pptx.addSlide()
      // pptxgenjs derives the media extension from `path` (not the data URL);
      // without this the JPEG bytes are written as .png and PowerPoint warns
      // that the presentation is corrupt.
      slide.background = { path: 'background.jpg', data: dataUrl }
      
      if (progress) progress(i / pdf.numPages)
    }
  } finally {
    await loadingTask.destroy()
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
// PPT -> PDF
// ---------------------------------------------------------
const EMU_PER_POINT = 914400 / 72

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

// Extract each text paragraph (joined runs) from a slide's XML, in document order.
function extractSlideText(slideXml: string): string[] {
  const paragraphs: string[] = []
  const pRegex = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g
  let match: RegExpExecArray | null
  while ((match = pRegex.exec(slideXml)) !== null) {
    const block = match[1]
    const runs: string[] = []
    const tRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g
    let t: RegExpExecArray | null
    while ((t = tRegex.exec(block)) !== null) {
      runs.push(decodeXmlEntities(t[1]))
    }
    const line = runs.join('').trim()
    if (line) paragraphs.push(line)
  }
  return paragraphs
}

async function pptToPdf(file: PdfFile | File, baseName: string, progress?: (v: number) => void, signal?: AbortSignal): Promise<ProcessedOutput> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const JSZip = (await import('jszip')).default
  const arrayBuffer = await getArrayBuffer(file)
  if (signal?.aborted) throw new Error('Aborted')

  const zipBytes = arrayBuffer instanceof ArrayBuffer ? new Uint8Array(arrayBuffer) : arrayBuffer
  const zip = await JSZip.loadAsync(zipBytes)

  // Slide dimensions from presentation.xml (EMU -> points), default 16:9.
  let slideW = 960
  let slideH = 540
  const presXml = await zip.file('ppt/presentation.xml')?.async('string')
  if (presXml) {
    const size = /<p:sldSz[^>]*cx="(\d+)"[^>]*cy="(\d+)"/.exec(presXml)
    if (size) {
      slideW = Math.round(Number(size[1]) / EMU_PER_POINT)
      slideH = Math.round(Number(size[2]) / EMU_PER_POINT)
    }
  }

  const slideFiles = Object.keys(zip.files)
    .filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => {
      const na = Number(/slide(\d+)\.xml$/.exec(a)?.[1] ?? 0)
      const nb = Number(/slide(\d+)\.xml$/.exec(b)?.[1] ?? 0)
      return na - nb
    })

  if (slideFiles.length === 0) throw new Error('No slides found in PPTX')

  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold)

  for (let i = 0; i < slideFiles.length; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const xml = await zip.file(slideFiles[i])!.async('string')
    const paragraphs = extractSlideText(xml).map(toWinAnsiSafe)

    const page = pdf.addPage([slideW, slideH])
    const margin = Math.round(slideW * 0.06)
    const bodySize = 13
    const lineHeight = bodySize * 1.4
    let y = slideH - margin

    // First paragraph treated as the slide title.
    const title = paragraphs[0]
    const body = paragraphs.slice(1)
    if (title) {
      for (const line of wrapText(fontBold, title, 22, slideW - margin * 2)) {
        page.drawText(line, { x: margin, y, size: 22, font: fontBold, color: rgb(0, 0, 0) })
        y -= 30
      }
      y -= 14
    }

    for (const para of body) {
      for (const line of wrapText(font, para, bodySize, slideW - margin * 2)) {
        if (y < margin) break
        page.drawText(line, { x: margin, y, size: bodySize, font, color: rgb(0.1, 0.1, 0.1) })
        y -= lineHeight
      }
      y -= 8
    }

    if (progress) progress((i + 1) / slideFiles.length)
  }

  return {
    id: crypto.randomUUID(),
    name: `${baseName}.pdf`,
    bytes: await pdf.save(),
    type: 'application/pdf'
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
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer })
  const pdf = await loadingTask.promise
  
  const escapedTitle = escapeHtml(baseName)
  let html = `<!DOCTYPE html><html><head><title>${escapedTitle}</title><style>
    body { background: #f0f0f0; margin: 0; padding: 20px; font-family: sans-serif; }
    .page { background: white; margin: 0 auto 20px; position: relative; box-shadow: 0 4px 8px rgba(0,0,0,0.1); }
    .text-layer { position: absolute; left: 0; top: 0; right: 0; bottom: 0; overflow: hidden; }
    .text-layer > span { position: absolute; white-space: pre; transform-origin: 0% 0%; }
  </style></head><body>`
  
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      if (signal?.aborted) throw new Error('Aborted')
      const page = await pdf.getPage(i)
      try {
        const viewport = page.getViewport({ scale: 1.0 })
        const textContent = await page.getTextContent()
        
        html += `<div class="page" style="width:${viewport.width}px; height:${viewport.height}px;">`
        html += `<div class="text-layer">`
        
        for (const item of textContent.items as any[]) {
          if (!item?.transform) continue
          const transform = item.transform
          const x = Number(transform[4]) || 0
          const fontSize = Math.abs(Number(transform[0])) || 12
          const y = viewport.height - (Number(transform[5]) || 0) - fontSize
          const fontName = escapeHtml(String(item.fontName ?? 'sans-serif'))
          html += `<span style="left:${x}px; top:${y}px; font-size:${fontSize}px; font-family:${fontName}">${escapeHtml(String(item.str ?? ''))}</span>`
        }
        
        html += `</div></div>`
      } finally {
        page.cleanup()
      }
      if (progress) progress(i / pdf.numPages)
    }
  } finally {
    await loadingTask.destroy()
  }
  
  html += `</body></html>`
  
  return {
    id: crypto.randomUUID(),
    name: `${baseName}.html`,
    bytes: new TextEncoder().encode(html),
    type: 'text/html'
  }
}

