import type { PdfFile, ProcessedOutput } from '../types'

/**
 * Encrypts a PDF with a user password.
 */
export async function protectPdf(file: PdfFile, password: string): Promise<ProcessedOutput> {
  const { encryptPDF } = await import('@pdfsmaller/pdf-encrypt-lite')
  const srcBuffer = await file.file.arrayBuffer()
  const bytes = new Uint8Array(srcBuffer)
  
  const encryptedBytes = await encryptPDF(bytes, password, {
    ownerPassword: password + '_owner',
    allowPrinting: true,
    allowModifying: false,
    allowCopying: false,
    allowAnnotating: false,
    allowFillingForms: false,
    allowExtraction: false,
    allowAssembly: false
  })
  
  return {
    id: crypto.randomUUID(),
    name: `protected_${file.name}`,
    bytes: encryptedBytes,
    type: 'application/pdf'
  }
}

/**
 * Removes encryption from a PDF given the correct password.
 */
export async function unlockPdf(file: PdfFile, password: string): Promise<ProcessedOutput> {
  const { PDFDocument } = await import('pdf-lib')
  const srcBuffer = await file.file.arrayBuffer()
  // Note: pdf-lib (as of 1.17) can parse some encrypted PDFs by passing password, 
  // but the TypeScript definitions do not include the password property in LoadOptions.
  // @ts-ignore
  const pdf = await PDFDocument.load(srcBuffer, { password })
  
  const bytes = await pdf.save()
  
  return {
    id: crypto.randomUUID(),
    name: `unlocked_${file.name}`,
    bytes,
    type: 'application/pdf'
  }
}
