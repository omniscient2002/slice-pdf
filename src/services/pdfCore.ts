import { PDFDocument, degrees } from 'pdf-lib'
import type { PdfFile, ProcessedOutput } from '../types'

/**
 * Merges multiple PDFs into a single PDF.
 */
export async function mergePdfs(files: PdfFile[], progress?: (val: number) => void): Promise<ProcessedOutput> {
  const mergedPdf = await PDFDocument.create()
  
  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    const srcDoc = await PDFDocument.load(await file.file.arrayBuffer())
    const copiedPages = await mergedPdf.copyPages(srcDoc, srcDoc.getPageIndices())
    copiedPages.forEach((page) => mergedPdf.addPage(page))
    
    if (progress) progress((i + 1) / files.length)
  }
  
  const bytes = await mergedPdf.save()
  return {
    id: crypto.randomUUID(),
    name: `merged_${files.length}_files.pdf`,
    bytes,
    type: 'application/pdf'
  }
}

/**
 * Organizes a single PDF by applying rotations and keeping only the requested page indices in the specified order.
 * @param file The source PDF file
 * @param pageOrder Array of objects defining the 0-indexed page index to keep and its rotation
 */
export async function organizePdf(
  file: PdfFile, 
  pageOrder: { index: number; rotation: number }[]
): Promise<ProcessedOutput> {
  const srcDoc = await PDFDocument.load(await file.file.arrayBuffer())
  const outDoc = await PDFDocument.create()
  
  // Extract just the indices we want in the order provided
  const indicesToCopy = pageOrder.map(p => p.index)
  const copiedPages = await outDoc.copyPages(srcDoc, indicesToCopy)
  
  copiedPages.forEach((page, i) => {
    const targetRotation = pageOrder[i].rotation
    // Add current rotation if the original page was already rotated
    const currentRotation = page.getRotation().angle
    page.setRotation(degrees((currentRotation + targetRotation) % 360))
    outDoc.addPage(page)
  })
  
  const bytes = await outDoc.save()
  return {
    id: crypto.randomUUID(),
    name: `organized_${file.name}`,
    bytes,
    type: 'application/pdf'
  }
}
