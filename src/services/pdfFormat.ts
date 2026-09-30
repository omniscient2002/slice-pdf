import type { PdfFile, ProcessedOutput } from '../types'
import { loadPdfDocument } from './fileHelpers'
import { toWinAnsiSafe } from './pdfText'

export interface WatermarkOptions {
  /** Point size. Omit to scale to the page, as before. */
  size?: number
  /** 0–1. Omit for the previous 0.5. */
  opacity?: number
  /** `diagonal` (default) or `center` — straight across the middle. */
  position?: 'diagonal' | 'center'
  /** Only stamp these 1-based page numbers. Omit for every page. */
  pages?: number[]
}

/**
 * Adds a watermark text to the PDF.
 *
 * The options exist because a flow stage needs them per file: a scanned report
 * wants a loud 60pt at 0.3 opacity while a text-only page wants a discreet one,
 * and a single setting for the whole batch makes one of those two wrong.
 */
export async function addWatermark(
  file: PdfFile,
  text: string,
  options: WatermarkOptions = {}
): Promise<ProcessedOutput> {
  const { rgb, degrees, StandardFonts } = await import('pdf-lib')
  const pdf = await loadPdfDocument(file)
  const safeText = toWinAnsiSafe(text)
  if (!safeText.trim()) {
    throw new Error('Watermark text contains no characters supported by the standard font.')
  }

  const helveticaFont = await pdf.embedFont(StandardFonts.HelveticaBold)
  const pages = pdf.getPages()
  const angle = (options.position === 'center' ? 0 : 45) * (Math.PI / 180)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const opacity = options.opacity ?? 0.5
  const only = options.pages ? new Set(options.pages) : null

  for (const [index, page] of pages.entries()) {
    if (only && !only.has(index + 1)) continue
    const { width, height } = page.getSize()
    // Scale the watermark to the page so the full word stays visible, unless an
    // explicit size was asked for.
    const size = options.size ?? Math.max(28, Math.min(width, height) * 0.09)
    const textWidth = helveticaFont.widthOfTextAtSize(safeText, size)
    const textHeight = helveticaFont.heightAtSize(size)

    // Position the origin so the ROTATED text is centered on the page.
    const x = width / 2 - (cos * textWidth - sin * textHeight) / 2
    const y = height / 2 - (sin * textWidth + cos * textHeight) / 2

    page.drawText(safeText, {
      x,
      y,
      size,
      font: helveticaFont,
      color: rgb(0.5, 0.5, 0.5),
      opacity,
      rotate: degrees(options.position === 'center' ? 0 : 45)
    })
  }

  const bytes = await pdf.save()

  return {
    id: crypto.randomUUID(),
    name: `watermarked_${file.name}`,
    bytes,
    type: 'application/pdf'
  }
}

/**
 * Adds page numbers to the bottom center of each page.
 */
export async function addPageNumbers(file: PdfFile): Promise<ProcessedOutput> {
  const { rgb, StandardFonts } = await import('pdf-lib')
  const pdf = await loadPdfDocument(file)
  
  const helveticaFont = await pdf.embedFont(StandardFonts.Helvetica)
  const pages = pdf.getPages()
  
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i]
    const { width } = page.getSize()
    const text = `Page ${i + 1} of ${pages.length}`
    const textWidth = helveticaFont.widthOfTextAtSize(text, 12)
    
    page.drawText(text, {
      x: width / 2 - textWidth / 2,
      y: 20,
      size: 12,
      font: helveticaFont,
      color: rgb(0, 0, 0)
    })
  }
  
  const bytes = await pdf.save()
  
  return {
    id: crypto.randomUUID(),
    name: `numbered_${file.name}`,
    bytes,
    type: 'application/pdf'
  }
}
