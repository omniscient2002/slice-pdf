import { PDFDocument, degrees } from 'pdf-lib'
import type { PdfFile, ProcessedOutput, SplitResult } from '../types'

/**
 * Splits a PDF file based on page boundary points.
 */
export async function splitPdf(item: PdfFile, points: number[], progress?: (value: number) => void): Promise<SplitResult[]> {
  const source = await PDFDocument.load(await item.file.arrayBuffer())
  const boundaries = [0, ...points, item.pages]
  const results: SplitResult[] = []
  for (let index = 0; index < boundaries.length - 1; index += 1) {
    const start = boundaries[index] + 1; const end = boundaries[index + 1]
    const output = await PDFDocument.create()
    const copiedPages = await output.copyPages(source, Array.from({ length: end - start + 1 }, (_, page) => page + start - 1))
    copiedPages.forEach((page) => output.addPage(page))
    results.push({ id: crypto.randomUUID(), fileId: item.id, name: `${item.name.replace(/\.pdf$/i, '')}_pages_${start}-${end}.pdf`, start, end, bytes: await output.save() })
    progress?.((index + 1) / (boundaries.length - 1))
  }
  return results
}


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
