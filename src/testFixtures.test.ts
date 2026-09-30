import { describe, it, expect } from 'vitest'
import { itemsFor, labelSummary, makeSamplePdf, pageCountOf } from './testFixtures'

describe('test fixtures', () => {
  it('builds a PDF with the requested number of pages', async () => {
    const bytes = await makeSamplePdf({ name: 'a', pages: 5 })
    expect(await pageCountOf(bytes)).toBe(5)
  })

  it('stamps an identifiable label on every page', async () => {
    const bytes = await makeSamplePdf({ name: 'alpha', pages: 3 })
    expect(await labelSummary(bytes)).toBe('alpha page 1|alpha page 2|alpha page 3')
  })

  it('survives a rewrite, so labels still read back after compression', async () => {
    const bytes = await makeSamplePdf({ name: 'alpha', pages: 2, withImage: true, imagePixels: 200_000 })
    const labels = await labelSummary(bytes)
    expect(labels.split('|')).toHaveLength(2)
  })

  it('reports a custom page size', async () => {
    const bytes = await makeSamplePdf({ name: 'wide', pages: 1, width: 1000, height: 400 })
    const { PDFDocument } = await import('pdf-lib')
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPage(0).getSize()).toEqual({ width: 1000, height: 400 })
  })

  it('makes items with an accurate page count', async () => {
    const items = await itemsFor([
      { name: 'a', pages: 4 },
      { name: 'b', pages: 1 },
    ])
    expect(items.map((i) => [i.id, i.pages, i.depth])).toEqual([
      ['fx-a', 4, 0],
      ['fx-b', 1, 0],
    ])
  })

  it('embeds a form field when asked', async () => {
    const bytes = await makeSamplePdf({ name: 'formy', pages: 1, withFormField: true })
    const { PDFDocument } = await import('pdf-lib')
    const doc = await PDFDocument.load(bytes)
    expect(doc.getForm().getFields()).toHaveLength(1)
  })
})
