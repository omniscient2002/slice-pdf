import type { PdfFile, ProcessedOutput } from '../types'
import { loadPdfDocument } from './fileHelpers'

/**
 * Splits a PDF file based on page boundary points.
 *
 * `options.lastPage` bounds the result. It exists because "split into pages
 * 1-3, 8-10" means four files, not four files where the last one also contains
 * pages 11 onwards — the original ran to the end of the document, so naming a
 * range that did not reach the last page silently appended everything the user
 * had excluded. Callers that want the whole tail (the Split tool, and the
 * "one file per page" flow mode) simply do not pass it.
 */
export async function splitPdf(
  item: PdfFile,
  points: number[],
  progress?: (value: number) => void,
  signal?: AbortSignal,
  options: { lastPage?: number } = {}
): Promise<ProcessedOutput[]> {
  const { PDFDocument } = await import('pdf-lib')
  const source = await loadPdfDocument(item, {})
  // Use the real page count from the loaded document rather than the UI cache,
  // which can be stale (e.g. after a previous operation rewrote the file).
  const pageCount = source.getPageCount()
  if (pageCount === 0) throw new Error('This PDF has no pages to split.')

  // Clamp rather than trust: a caller passing 999 for a 20-page document should
  // get 20 pages, not an error and not an empty result.
  const lastPage = options.lastPage === undefined
    ? pageCount
    : Math.min(pageCount, Math.max(1, Math.round(options.lastPage)))
  if (lastPage < 1) throw new Error('This PDF has no pages to split.')

  // Sanitize split points: integers strictly inside (0, lastPage), sorted, de-duplicated.
  const cleaned = Array.from(new Set(
    points
      .map(p => Math.round(p))
      .filter(p => Number.isInteger(p) && p > 0 && p < lastPage)
  )).sort((a, b) => a - b)
  const boundaries = [0, ...cleaned, lastPage]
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
  if (files.length === 0) throw new Error('Add at least one PDF to merge.')
  const { PDFDocument, PageSizes } = await import('pdf-lib')
  const mergedPdf = await PDFDocument.create()
  const normalizeToA4 = options.normalizeToA4 ?? false

  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const file = files[i]
    const srcDoc = await loadPdfDocument(file, {})
    const pages = srcDoc.getPages()

    if (!normalizeToA4) {
      // copyPages preserves /Rotate, CropBox, annotations, links and form fields,
      // which embedPage silently discards.
      const copied = await mergedPdf.copyPages(srcDoc, pages.map((_, index) => index))
      copied.forEach((page) => mergedPdf.addPage(page))
    } else {
      for (const page of pages) {
        const rotation = ((page.getRotation().angle % 360) + 360) % 360
        const { width, height } = page.getSize()
        const visualWidth = (rotation === 90 || rotation === 270) ? height : width
        const visualHeight = (rotation === 90 || rotation === 270) ? width : height

        if (rotation !== 0) {
          // Normalising a rotated page via embedding would draw it unrotated and
          // mis-sized, so preserve it exactly instead of corrupting it.
          const copied = await mergedPdf.copyPages(srcDoc, [pages.indexOf(page)])
          mergedPdf.addPage(copied[0])
          continue
        }

        const embeddedPage = await mergedPdf.embedPage(page)
        const isLandscape = visualWidth > visualHeight
        const pageDimensions = (isLandscape ? [PageSizes.A4[1], PageSizes.A4[0]] : PageSizes.A4) as [number, number]
        const scale = Math.min(pageDimensions[0] / visualWidth, pageDimensions[1] / visualHeight)
        const scaledWidth = visualWidth * scale
        const scaledHeight = visualHeight * scale
        const x = (pageDimensions[0] - scaledWidth) / 2
        const y = (pageDimensions[1] - scaledHeight) / 2

        const newPage = mergedPdf.addPage(pageDimensions)
        newPage.drawPage(embeddedPage, { x, y, width: scaledWidth, height: scaledHeight })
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
  const { PDFDocument, degrees } = await import('pdf-lib')
  const srcDoc = await loadPdfDocument(file, {})
  const outDoc = await PDFDocument.create()
  
  // Keep only valid, in-range page indices in the order provided.
  const pageCount = srcDoc.getPageCount()
  const validOrder = pageOrder.filter(p => Number.isInteger(p.index) && p.index >= 0 && p.index < pageCount)
  if (validOrder.length === 0) throw new Error('Select at least one page to keep.')
  const indicesToCopy = validOrder.map(p => p.index)
  const copiedPages = await outDoc.copyPages(srcDoc, indicesToCopy)
  
  copiedPages.forEach((page, i) => {
    if (signal?.aborted) throw new Error('Aborted')
    const targetRotation = validOrder[i].rotation
    // Add current rotation if the original page was already rotated
    const currentRotation = page.getRotation().angle
    page.setRotation(degrees((currentRotation + targetRotation) % 360))
    outDoc.addPage(page)
    progress?.((i + 1) / copiedPages.length)
  })
  
  const bytes = await outDoc.save()
  return {
    id: crypto.randomUUID(),
    // file.name already includes ".pdf"; concatenating blindly produced
    // "organized_report.pdf.pdf".
    name: `organized_${file.name.replace(/\.pdf$/i, '')}.pdf`,
    bytes,
    type: 'application/pdf'
  }
}
