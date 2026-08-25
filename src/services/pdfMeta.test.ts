import { describe, it, expect } from 'vitest'
import { getPdfMetadata, setPdfMetadata } from './pdfMeta'
import { PDFDocument } from 'pdf-lib'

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

describe('pdfMeta', () => {
  it('reads embedded metadata from a PDF', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage()
    pdf.setTitle('My Title')
    pdf.setAuthor('My Author')
    pdf.setSubject('My Subject')
    pdf.setKeywords(['alpha', 'beta', 'gamma'])
    pdf.setCreator('Creator App')
    const bytes = await pdf.save()

    const meta = await getPdfMetadata(makeItem(bytes))
    expect(meta.title).toBe('My Title')
    expect(meta.author).toBe('My Author')
    expect(meta.subject).toBe('My Subject')
    expect(meta.keywords).toContain('alpha')
    expect(meta.creator).toBe('Creator App')
  })

  it('returns empty strings when the PDF has no metadata', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage()
    const bytes = await pdf.save()

    const meta = await getPdfMetadata(makeItem(bytes))
    expect(meta.title).toBe('')
    expect(meta.author).toBe('')
    expect(meta.subject).toBe('')
    expect(meta.keywords).toBe('')
  })

  it('writes metadata and reads it back (keywords split on commas)', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage()
    const bytes = await pdf.save()
    const item = makeItem(bytes)

    const [out] = await setPdfMetadata(item, {
      title: 'New Title',
      author: 'New Author',
      subject: 'New Subject',
      keywords: 'one, two, three',
      creator: 'New Creator',
      producer: 'New Producer',
    })

    const result = await PDFDocument.load(out.bytes)
    expect(result.getTitle()).toBe('New Title')
    expect(result.getAuthor()).toBe('New Author')
    expect(result.getSubject()).toBe('New Subject')
    expect(result.getKeywords()).toContain('one')
    expect(result.getKeywords()).toContain('two')
    expect(result.getKeywords()).toContain('three')
    expect(result.getCreator()).toBe('New Creator')
  })
})
