import { PDFDocument, rgb, degrees, StandardFonts } from 'pdf-lib'
import type { PdfFile, ProcessedOutput } from '../types'

/**
 * Adds a watermark text to the PDF diagonally.
 */
export async function addWatermark(file: PdfFile, text: string): Promise<ProcessedOutput> {
  const srcBuffer = await file.file.arrayBuffer()
  const pdf = await PDFDocument.load(srcBuffer)
  
  const helveticaFont = await pdf.embedFont(StandardFonts.HelveticaBold)
  const pages = pdf.getPages()
  
  for (const page of pages) {
    const { width, height } = page.getSize()
    const textWidth = helveticaFont.widthOfTextAtSize(text, 50)
    const textHeight = helveticaFont.heightAtSize(50)
    
    // Center of the page
    const centerX = width / 2
    const centerY = height / 2
    
    // Draw text with a very visible color and no opacity to ensure it renders
    page.drawText(text, {
      x: centerX - (textWidth / 2),
      y: centerY - (textHeight / 2),
      size: 50,
      font: helveticaFont,
      color: rgb(1, 0, 0),
      rotate: degrees(45)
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
  const srcBuffer = await file.file.arrayBuffer()
  const pdf = await PDFDocument.load(srcBuffer)
  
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
