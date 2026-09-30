import { describe, it, expect } from 'vitest'
import { MIN_PASSWORD_LENGTH, protectPdf, unlockPdf } from './pdfSecurity'
import { PDFDocument } from 'pdf-lib'

async function makePdfItem() {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage()
  page.drawText('secret content', { x: 50, y: 50 })
  const bytes = await pdf.save()
  return {
    id: '1',
    name: 'doc.pdf',
    pages: 1,
    size: bytes.length,
    status: 'ready' as const,
    file: new File([bytes as any], 'doc.pdf', { type: 'application/pdf' }),
    bytes
  }
}

describe('pdfSecurity', () => {
  it('encrypts and decrypts a PDF round-trip', async () => {
    const item = await makePdfItem()

    const protectedOutput = await protectPdf(item, 'correct-horse')
    expect(protectedOutput.name).toBe('protected_doc.pdf')

    // Encrypted bytes must differ from the original.
    expect(Array.from(protectedOutput.bytes)).not.toEqual(Array.from(item.bytes))

    const unlocked = await unlockPdf({ ...item, bytes: protectedOutput.bytes }, 'correct-horse')
    expect(unlocked.name).toBe('unlocked_doc.pdf')

    const restored = await PDFDocument.load(unlocked.bytes)
    expect(restored.getPageCount()).toBe(1)
  })

  it('rejects a wrong password on unlock', async () => {
    const item = await makePdfItem()
    const protectedOutput = await protectPdf(item, 'correct-password')

    await expect(unlockPdf({ ...item, bytes: protectedOutput.bytes }, 'wrong-password')).rejects.toThrow()
  })

  it('rejects empty or too-short passwords on protect', async () => {
    const item = await makePdfItem()
    await expect(protectPdf(item, '')).rejects.toThrow()
    await expect(protectPdf(item, 'ab')).rejects.toThrow()
    // One short of the limit, which used to be accepted.
    await expect(protectPdf(item, 'a'.repeat(MIN_PASSWORD_LENGTH - 1))).rejects.toThrow()
  })

  it('accepts a password at exactly the minimum length', async () => {
    const item = await makePdfItem()
    const password = 'a'.repeat(MIN_PASSWORD_LENGTH)
    const output = await protectPdf(item, password)
    expect(output.bytes.byteLength).toBeGreaterThan(0)
  })
})
