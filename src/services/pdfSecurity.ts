import type { PdfFile, ProcessedOutput } from '../types'

function toUint8Array(src: Uint8Array | ArrayBuffer): Uint8Array {
  return src instanceof Uint8Array ? new Uint8Array(src) : new Uint8Array(src.slice(0))
}

/**
 * Generate an unguessable owner password. Deriving it from the user password
 * (as before) let anyone who knew the user password bypass the permission flags.
 */
function randomOwnerPassword(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Encrypts a PDF with a user password using AES-256 (PDF 2.0, V=5/R=6).
 */
export async function protectPdf(file: PdfFile, password: string): Promise<ProcessedOutput> {
  if (!password) throw new Error('Please enter a password.')
  if (password.length < 3) throw new Error('Password must be at least 3 characters.')

  const { encryptPDF } = await import('@pdfsmaller/pdf-encrypt')
  const srcBuffer = file.bytes ?? await file.file.arrayBuffer()
  const bytes = toUint8Array(srcBuffer)

  const encryptedBytes = await encryptPDF(bytes, password, {
    ownerPassword: randomOwnerPassword(),
    algorithm: 'AES-256',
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
 * Removes encryption from a PDF given the correct user or owner password.
 */
export async function unlockPdf(file: PdfFile, password: string): Promise<ProcessedOutput> {
  if (!password) throw new Error('Please enter a password.')

  const { decryptPDF } = await import('@pdfsmaller/pdf-decrypt')
  const srcBuffer = file.bytes ?? await file.file.arrayBuffer()
  const bytes = toUint8Array(srcBuffer)

  const decrypted = await decryptPDF(bytes, password)

  return {
    id: crypto.randomUUID(),
    name: `unlocked_${file.name}`,
    bytes: decrypted,
    type: 'application/pdf'
  }
}
