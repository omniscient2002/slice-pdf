import { describe, it, expect } from 'vitest'
import { applyAnnotations } from './pdfEdit'
import { PDFDocument } from 'pdf-lib'
import { createCanvas } from '@napi-rs/canvas'
import type { AnnotationItem } from '../types'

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

describe('pdfEdit', () => {
  it('applies text and rectangle annotations', async () => {
    const pdf = await PDFDocument.create()
    const page = pdf.addPage([300, 300])
    const { width, height } = page.getSize()
    const bytes = await pdf.save()

    const annotations: AnnotationItem[] = [
      { id: 'a1', pageIndex: 1, type: 'text', x: 40, y: 40, width: 200, height: 18, content: 'Hello annotation', scale: 1 },
      { id: 'a2', pageIndex: 1, type: 'rect', x: 20, y: 20, width: 100, height: 60, color: '#ff0000', scale: 1 },
    ]

    const out = await applyAnnotations(makeItem(bytes), annotations)
    expect(out.name).toBe('annotated_doc.pdf')

    const result = await PDFDocument.load(out.bytes)
    expect(result.getPageCount()).toBe(1)
    // Output must differ from the (blank) input.
    expect(out.bytes.length).toBeGreaterThan(bytes.length)
  })

  it('embeds an image annotation from a data URL', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage([300, 300])
    const bytes = await pdf.save()

    const canvas = createCanvas(20, 20)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, 20, 20)
    const dataUrl = canvas.toDataURL('image/png')

    const annotations: AnnotationItem[] = [
      { id: 'img1', pageIndex: 1, type: 'image', x: 50, y: 50, width: 40, height: 40, content: dataUrl, scale: 1 },
    ]

    const out = await applyAnnotations(makeItem(bytes), annotations)
    const result = await PDFDocument.load(out.bytes)
    expect(result.getPageCount()).toBe(1)
  })

  it('ignores annotations on out-of-range pages', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage([300, 300])
    const bytes = await pdf.save()

    const annotations: AnnotationItem[] = [
      { id: 'bad', pageIndex: 99, type: 'text', x: 0, y: 0, content: 'ignored', scale: 1 },
    ]

    const out = await applyAnnotations(makeItem(bytes), annotations)
    const result = await PDFDocument.load(out.bytes)
    expect(result.getPageCount()).toBe(1)
  })
})
