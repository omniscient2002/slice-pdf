import { degrees, PDFDocument } from 'pdf-lib'
import type { PdfFile, ProcessedOutput } from '../types'
import { loadPdfDocument } from './fileHelpers'

/**
 * Splits a PDF file based on page boundary points.
 */
export async function splitPdf(item: PdfFile, points: number[], progress?: (value: number) => void, signal?: AbortSignal): Promise<ProcessedOutput[]> {
  const source = await loadPdfDocument(item, {})
  const boundaries = [0, ...points, item.pages]
  const results: ProcessedOutput[] = []
  for (let index = 0; index < boundaries.length - 1; index += 1) {
    if (signal?.aborted) throw new Error('Aborted')
    const start = boundaries[index] + 1; const end = boundaries[index + 1]
    const output = await PDFDocument.create()
    const copiedPages = await output.copyPages(source, Array.from({ length: end - start + 1 }, (_, page) => page + start - 1))
    copiedPages.forEach((page) => output.addPage(page))
    results.push({ id: crypto.randomUUID(), fileId: item.id, name: `${item.name.replace(/\.pdf$/i, '')}_pages_${start}-${end}.pdf`, bytes: await output.save() })
    progress?.((index + 1) / (boundaries.length - 1))
  }
  return results
}


/**
 * Merges multiple PDFs into a single PDF.
 * By default preserves each page's original dimensions.
 * Set normalizeToA4 to true to fit every page onto A4 (scaled and centered).
 */
export async function mergePdfs(
  files: PdfFile[], 
  options: { normalizeToA4?: boolean } = {},
  progress?: (val: number) => void, 
  signal?: AbortSignal
): Promise<ProcessedOutput> {
  const { PageSizes } = await import('pdf-lib')
  const mergedPdf = await PDFDocument.create()
  const normalizeToA4 = options.normalizeToA4 ?? false

  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const file = files[i]
    const srcDoc = await loadPdfDocument(file, {})
    
    const pages = srcDoc.getPages()
    
    for (let j = 0; j < pages.length; j++) {
      const embeddedPage = await mergedPdf.embedPage(pages[j])
      const dims = embeddedPage.scale(1)
      
      if (normalizeToA4) {
        const isLandscape = dims.width > dims.height
        const pageDimensions = (isLandscape ? [PageSizes.A4[1], PageSizes.A4[0]] : PageSizes.A4) as [number, number]
        
        const newPage = mergedPdf.addPage(pageDimensions)
        
        const scale = Math.min(pageDimensions[0] / dims.width, pageDimensions[1] / dims.height)
        const scaledWidth = dims.width * scale
        const scaledHeight = dims.height * scale
        
        const x = (pageDimensions[0] - scaledWidth) / 2
        const y = (pageDimensions[1] - scaledHeight) / 2
        
        newPage.drawPage(embeddedPage, {
          x,
          y,
          width: scaledWidth,
          height: scaledHeight
        })
      } else {
        const newPage = mergedPdf.addPage([dims.width, dims.height])
        newPage.drawPage(embeddedPage)
      }
    }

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
  pageOrder: { index: number; rotation: number }[],
  progress?: (value: number) => void,
  signal?: AbortSignal
): Promise<ProcessedOutput> {
  const srcDoc = await loadPdfDocument(file, {})
  const outDoc = await PDFDocument.create()
  
  // Extract just the indices we want in the order provided
  const indicesToCopy = pageOrder.map(p => p.index)
  const copiedPages = await outDoc.copyPages(srcDoc, indicesToCopy)
  
  copiedPages.forEach((page, i) => {
    if (signal?.aborted) throw new Error('Aborted')
    const targetRotation = pageOrder[i].rotation
    // Add current rotation if the original page was already rotated
    const currentRotation = page.getRotation().angle
    page.setRotation(degrees((currentRotation + targetRotation) % 360))
    outDoc.addPage(page)
    progress?.((i + 1) / copiedPages.length)
  })
  
  const bytes = await outDoc.save()
  return {
    id: crypto.randomUUID(),
    name: `organized_${file.name}`,
    bytes,
    type: 'application/pdf'
  }
}
