import { describe, it, expect } from 'vitest'
import { flattenForm, signPdf } from './pdfForms'
import { PDFDocument } from 'pdf-lib'
import { createCanvas } from '@napi-rs/canvas'

function makeItem(bytes: Uint8Array, name = 'doc.pdf') {
  return {
    id: '1',
    name,
    pages: 1,
    size: bytes.length,
    status: 'ready' as const,
    file: new File([bytes as any], name, { type: 'application/pdf' }),
    bytes,
  }
}

describe('pdfForms', () => {
  it('flattenForm produces a valid PDF', async () => {
    const pdf = await PDFDocument.create()
    const page = pdf.addPage([400, 400])
    const form = pdf.getForm()
    const field = form.createTextField('name')
    field.setText('Alice')
    field.addToPage(page, { x: 50, y: 50, width: 200, height: 24 })
    const bytes = await pdf.save()

    const out = await flattenForm(makeItem(bytes))
    expect(out.name).toBe('flattened_doc.pdf')

    const result = await PDFDocument.load(out.bytes)
    expect(result.getPageCount()).toBe(1)
  })

  it('signPdf embeds a signature image on the first page', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage([400, 400])
    const bytes = await pdf.save()

    const canvas = createCanvas(150, 50)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, 150, 50)
    const signature = canvas.toDataURL('image/png')

    const out = await signPdf(makeItem(bytes), signature, 0, 0.5, 0.8, 150, 50)
    expect(out.name).toBe('signed_doc.pdf')

    const result = await PDFDocument.load(out.bytes)
    expect(result.getPageCount()).toBe(1)
    // Embedding the signature image must increase the file size.
    expect(out.bytes.length).toBeGreaterThan(bytes.length)
  })

  it('signPdf rejects a non-data-URL signature', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage([400, 400])
    const bytes = await pdf.save()

    await expect(signPdf(makeItem(bytes), 'https://example.com/sig.png')).rejects.toThrow()
  })
})
