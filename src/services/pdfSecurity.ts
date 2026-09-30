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
 * Permission flags for an encrypted PDF. Defaults match the previous hard-coded
 * behaviour (print only, everything else denied) so existing callers are
 * unaffected; callers that need a different set can now pass one explicitly.
 */
export interface PdfPermissions {
  allowPrinting?: boolean
  allowModifying?: boolean
  allowCopying?: boolean
  allowAnnotating?: boolean
  allowFillingForms?: boolean
  allowExtraction?: boolean
  allowAssembly?: boolean
}

const DEFAULT_PERMISSIONS: Required<PdfPermissions> = {
  allowPrinting: true,
  allowModifying: false,
  allowCopying: false,
  allowAnnotating: false,
  allowFillingForms: false,
  allowExtraction: false,
  allowAssembly: false
}

/**
 * The shortest password this will accept.
 *
 * The check used to be three characters. AES-256 is what is actually protecting
 * the file, so the limit was never about the cipher — it was only refusing to
 * look unserious. A three-character password on a real document is not
 * protection at all, and offering it is worse than not offering encryption,
 * because the badge on the file says it is encrypted.
 *
 * Eight is still low by any standard and is deliberately not higher: this is a
 * convenience for locking a document you are handing over, and a rule that
 * rejects a passphrase someone actually chose is a rule that pushes people to
 * pick something worse.
 */
export const MIN_PASSWORD_LENGTH = 8

/**
 * Encrypts a PDF with a user password using AES-256 (PDF 2.0, V=5/R=6).
 */
export async function protectPdf(
  file: PdfFile,
  password: string,
  permissions: PdfPermissions = {}
): Promise<ProcessedOutput> {
  if (!password) throw new Error('Please enter a password.')
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`)
  }

  const { encryptPDF } = await import('@pdfsmaller/pdf-encrypt')
  const srcBuffer = file.bytes ?? await file.file.arrayBuffer()
  const bytes = toUint8Array(srcBuffer)

  const perms = { ...DEFAULT_PERMISSIONS, ...permissions }
  const notes: string[] = []
  if (perms.allowExtraction || perms.allowCopying) {
    notes.push('Text and images in this PDF can still be copied by the recipient.')
  }
  if (perms.allowPrinting) {
    notes.push('Printing is allowed.')
  }

  const encryptedBytes = await encryptPDF(bytes, password, {
    ownerPassword: randomOwnerPassword(),
    algorithm: 'AES-256',
    ...perms
  })

  return {
    id: crypto.randomUUID(),
    name: `protected_${file.name}`,
    bytes: encryptedBytes,
    type: 'application/pdf',
    warnings: notes.length ? notes : undefined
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
