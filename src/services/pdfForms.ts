import type { PdfFile, ProcessedOutput } from '../types'
import { loadPdfDocument } from './fileHelpers'

/**
 * Flattens a PDF form, baking all interactive fields into the document.
 */
export async function flattenForm(file: PdfFile): Promise<ProcessedOutput> {
  const pdf = await loadPdfDocument(file)
  
  const form = pdf.getForm()
  form.flatten()
  
  const bytes = await pdf.save()
  
  return {
    id: crypto.randomUUID(),
    name: `flattened_${file.name}`,
    bytes,
    type: 'application/pdf'
  }
}

/**
 * Stamped a signature image onto the document at a specific location on the first page.
 */
export async function signPdf(
  file: PdfFile, 
  signatureDataUrl: string, 
  pageIndex: number = 0, // 0-indexed
  xPercent: number = 0.5, 
  yPercent: number = 0.8, 
  width: number = 150, 
  height: number = 50
): Promise<ProcessedOutput> {
  const pdf = await loadPdfDocument(file)

  if (!signatureDataUrl) {
    throw new Error('No signature data provided')
  }

  // Only accept data: URLs (never fetch arbitrary external resources).
  const mimeMatch = /^data:(image\/(png|jpe?g));base64,/.exec(signatureDataUrl)
  if (!mimeMatch) {
    throw new Error('Signature image is not a valid data URL')
  }
  const mime = mimeMatch[1]
  const base64 = signatureDataUrl.slice(signatureDataUrl.indexOf(',') + 1)
  const binary = atob(base64)
  const imgBuffer = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) imgBuffer[i] = binary.charCodeAt(i)
  if (imgBuffer.byteLength === 0) {
    throw new Error('Signature image is empty')
  }

  const image = mime === 'image/png'
    ? await pdf.embedPng(imgBuffer)
    : await pdf.embedJpg(imgBuffer)

  const pages = pdf.getPages()
  if (pageIndex < 0 || pageIndex >= pages.length) {
    throw new Error(`Invalid page index ${pageIndex}`)
  }

  const page = pages[pageIndex]
  const pageWidth = page.getSize().width
  const pageHeight = page.getSize().height

  // xPercent/yPercent are from the UI where (0,0) is top-left.
  // We want the signature centered on that point.
  const x = pageWidth * xPercent - width / 2
  const top = pageHeight * yPercent - height / 2
  const y = pageHeight - top - height

  page.drawImage(image, {
    x,
    y,
    width,
    height
  })
  
  const bytes = await pdf.save()
  
  return {
    id: crypto.randomUUID(),
    name: `signed_${file.name}`,
    bytes,
    type: 'application/pdf'
  }
}
