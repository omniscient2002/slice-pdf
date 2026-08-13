import type { PdfFile, ProcessedOutput } from '../types'

export type ConversionType = 
  | 'pdf_to_word' | 'word_to_pdf' 
  | 'pdf_to_excel' | 'excel_to_pdf'
  | 'pdf_to_ppt' | 'ppt_to_pdf'
  | 'pdf_to_jpg' | 'jpg_to_pdf'
  | 'pdf_to_html' | 'pdf_to_text'

async function getPdfJs() {
  const pdfjsLib = await import('pdfjs-dist')
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString()
  }
  return pdfjsLib
}

export async function convertDocument(
  file: PdfFile | File, 
  type: ConversionType, 
  progress?: (val: number) => void
): Promise<ProcessedOutput[]> {
  const actualFile = file instanceof File ? file : file.file
  const fileName = actualFile.name.replace(/\.[^/.]+$/, '')

  switch (type) {
    case 'pdf_to_text':
      return [await pdfToText(actualFile, fileName, progress)]
    case 'pdf_to_jpg':
      return await pdfToImages(actualFile, fileName, progress)
    case 'jpg_to_pdf':
      return [await imageToPdf(actualFile, fileName)]
    case 'pdf_to_word':
      return [await pdfToWord(actualFile, fileName, progress)]
    case 'word_to_pdf':
      return [await wordToPdf(actualFile, fileName, progress)]
    case 'pdf_to_excel':
      return [await pdfToExcel(actualFile, fileName, progress)]
    case 'excel_to_pdf':
      return [await excelToPdf(actualFile, fileName, progress)]
    case 'pdf_to_ppt':
      return [await pdfToPpt(actualFile, fileName, progress)]
    case 'pdf_to_html':
      return [await pdfToHtml(actualFile, fileName, progress)]
    default:
      throw new Error(`Conversion type ${type} not yet implemented`)
  }
}

// ---------------------------------------------------------
// PDF -> Text
// ---------------------------------------------------------
async function pdfToText(file: File, baseName: string, progress?: (v: number) => void): Promise<ProcessedOutput> {
  const pdfjsLib = await getPdfJs()
  const arrayBuffer = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  let fullText = ''
  
  for (let i = 1; i <= pdf.numPages; i++) {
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
async function pdfToImages(file: File, baseName: string, progress?: (v: number) => void): Promise<ProcessedOutput[]> {
  const pdfjsLib = await getPdfJs()
  const arrayBuffer = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  const outputs: ProcessedOutput[] = []
  
  for (let i = 1; i <= pdf.numPages; i++) {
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
async function imageToPdf(file: File, baseName: string): Promise<ProcessedOutput> {
  const { PDFDocument } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  const arrayBuffer = await file.arrayBuffer()
  let image
  if (file.type === 'image/jpeg') {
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
async function pdfToWord(file: File, baseName: string, progress?: (v: number) => void): Promise<ProcessedOutput> {
  const pdfjsLib = await getPdfJs()
  const { Document, Paragraph, TextRun, Packer } = await import('docx')
  const arrayBuffer = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  const paragraphs: any[] = []
  
  for (let i = 1; i <= pdf.numPages; i++) {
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
async function wordToPdf(file: File, baseName: string, progress?: (v: number) => void): Promise<ProcessedOutput> {
  const mammoth = await import('mammoth')
  const { PDFDocument } = await import('pdf-lib')
  const arrayBuffer = await file.arrayBuffer()
  const result = await mammoth.extractRawText({ arrayBuffer })
  const text = result.value
  
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([595.28, 841.89]) // A4
  const { width, height } = page.getSize()
  
  page.drawText(text.substring(0, 3000), { x: 50, y: height - 50, size: 12, maxWidth: width - 100 })
  
  if (progress) progress(1)
  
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
async function pdfToExcel(file: File, baseName: string, progress?: (v: number) => void): Promise<ProcessedOutput> {
  const pdfjsLib = await getPdfJs()
  const XLSX = await import('xlsx')
  const arrayBuffer = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  
  const wb = XLSX.utils.book_new()
  
  for (let i = 1; i <= pdf.numPages; i++) {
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
async function excelToPdf(file: File, baseName: string, progress?: (v: number) => void): Promise<ProcessedOutput> {
  const XLSX = await import('xlsx')
  const { PDFDocument } = await import('pdf-lib')
  const arrayBuffer = await file.arrayBuffer()
  const wb = XLSX.read(arrayBuffer, { type: 'array' })
  
  const pdf = await PDFDocument.create()
  
  for (let i = 0; i < wb.SheetNames.length; i++) {
    const sheetName = wb.SheetNames[i]
    const ws = wb.Sheets[sheetName]
    const csv = XLSX.utils.sheet_to_csv(ws)
    
    const page = pdf.addPage([595.28, 841.89])
    page.drawText(csv.substring(0, 3000), { x: 50, y: 800, size: 10, maxWidth: 500 })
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
async function pdfToPpt(file: File, baseName: string, progress?: (v: number) => void): Promise<ProcessedOutput> {
  const pdfjsLib = await getPdfJs()
  const PptxGenJS = (await import('pptxgenjs')).default
  const arrayBuffer = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  const pptx = new PptxGenJS()
  
  for (let i = 1; i <= pdf.numPages; i++) {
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
async function pdfToHtml(file: File, baseName: string, progress?: (v: number) => void): Promise<ProcessedOutput> {
  const pdfjsLib = await getPdfJs()
  const arrayBuffer = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  
  let html = `<!DOCTYPE html><html><head><title>${baseName}</title><style>
    body { background: #f0f0f0; margin: 0; padding: 20px; font-family: sans-serif; }
    .page { background: white; margin: 0 auto 20px; position: relative; box-shadow: 0 4px 8px rgba(0,0,0,0.1); }
    .text-layer { position: absolute; left: 0; top: 0; right: 0; bottom: 0; overflow: hidden; }
    .text-layer > span { position: absolute; white-space: pre; transform-origin: 0% 0%; }
  </style></head><body>`
  
  for (let i = 1; i <= pdf.numPages; i++) {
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
      html += `<span style="left:${x}px; top:${y}px; font-size:${fontSize}px; font-family:${item.fontName}">${item.str}</span>`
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

