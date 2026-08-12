import { PDFDocument } from 'pdf-lib'
import type { PdfFile, ProcessedOutput } from '../types'

/**
 * Flattens a PDF form, baking all interactive fields into the document.
 */
export async function flattenForm(file: PdfFile): Promise<ProcessedOutput> {
  const srcBuffer = await file.file.arrayBuffer()
  const pdf = await PDFDocument.load(srcBuffer)
  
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
  x: number = 50, 
  y: number = 50, 
  width: number = 200, 
  height: number = 100
): Promise<ProcessedOutput> {
  const srcBuffer = await file.file.arrayBuffer()
  const pdf = await PDFDocument.load(srcBuffer)
  
  const imgBuffer = await fetch(signatureDataUrl).then(res => res.arrayBuffer())
  
  const image = signatureDataUrl.includes('png') 
    ? await pdf.embedPng(imgBuffer) 
    : await pdf.embedJpg(imgBuffer)
    
  const pages = pdf.getPages()
  const page = pages[pageIndex]
  const pageHeight = page.getSize().height
  
  // Coordinate inversion for pdf-lib
  page.drawImage(image, {
    x,
    y: pageHeight - y - height,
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
