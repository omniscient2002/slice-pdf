import type { PdfFile, SplitResult } from '../types'

export type CompressionLevel = 'low' | 'medium' | 'high'

export async function compressPdf(item: PdfFile, level: CompressionLevel, progress?: (value: number) => void): Promise<SplitResult[]> {
  const { PDFDocument } = await import('pdf-lib')
  
  if (level === 'low') {
    // Low: just garbage collection via pdf-lib
    const source = await PDFDocument.load(await item.file.arrayBuffer(), { ignoreEncryption: false })
    const bytes = await source.save({ useObjectStreams: false })
    progress?.(1)
    return [{
      id: crypto.randomUUID(),
      fileId: item.id,
      name: `${item.name.replace(/\.pdf$/i, '')}_compressed.pdf`,
      start: 1,
      end: item.pages,
      bytes
    }]
  }

  // Medium / High: Rasterize to canvas, compress, and create new PDF
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString()
  
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await item.file.arrayBuffer()) }).promise
  const newPdf = await PDFDocument.create()
  
  const scale = level === 'medium' ? 1.5 : 1.0; 
  const quality = level === 'medium' ? 0.6 : 0.3;

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const viewport = page.getViewport({ scale })
    
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) continue

    canvas.width = viewport.width
    canvas.height = viewport.height
    
    await page.render({ canvasContext: ctx, viewport, canvas }).promise
    
    const base64Img = canvas.toDataURL('image/jpeg', quality)
    const imgElement = await newPdf.embedJpg(base64Img)
    
    // Create page matching original PDF dimensions (not the scaled rasterized ones)
    const originalViewport = page.getViewport({ scale: 1.0 })
    const newPage = newPdf.addPage([originalViewport.width, originalViewport.height])
    
    newPage.drawImage(imgElement, {
      x: 0,
      y: 0,
      width: originalViewport.width,
      height: originalViewport.height,
    })
    
    progress?.(i / pdf.numPages)
    page.cleanup()
  }

  const bytes = await newPdf.save()

  // Fallback: If rasterization actually increased the file size (very common for 
  // small text-heavy vector PDFs), fallback to returning the original file instead!
  if (bytes.byteLength >= item.file.size) {
    return [{
      id: crypto.randomUUID(),
      fileId: item.id,
      name: `${item.name.replace(/\.pdf$/i, '')}_compressed.pdf`,
      start: 1,
      end: item.pages,
      bytes: new Uint8Array(await item.file.arrayBuffer())
    }]
  }

  return [{
    id: crypto.randomUUID(),
    fileId: item.id,
    name: `${item.name.replace(/\.pdf$/i, '')}_compressed.pdf`,
    start: 1,
    end: item.pages,
    bytes
  }]
}
