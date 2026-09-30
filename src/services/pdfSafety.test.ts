import { describe, it, expect } from 'vitest'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { inspectPdf } from './pdfSafety'
import type { PdfFile } from '../types'

/**
 * Builds a PDF by hand from raw bytes.
 *
 * pdf-lib's PDFCatalog only serialises the keys it knows about, so you cannot
 * inject /Names/JavaScript, /OpenAction or /Launch through the object model.
 * A safety scanner's real input is arbitrary bytes off the internet, so the
 * fixtures here are assembled the same way — which also proves the inspector
 * reads a genuine object graph rather than a convenient in-memory one.
 */
function buildRawPdf(objects: string[]): Uint8Array {
  let out = '%PDF-1.7\n'
  const offsets: number[] = []
  objects.forEach((body, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`
  return new TextEncoder().encode(out)
}

const CONTENT = `<< /Length 44 >>\nstream\nBT /F1 12 Tf 50 780 Td (Hello) Tj ET\nendstream`

/** A benign single-page PDF with no risky constructs. */
function benignRaw(): Uint8Array {
  return buildRawPdf([
    `<< /Type /Catalog /Pages 2 0 R >>`,
    `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`,
    CONTENT,
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`
  ])
}

async function toPdfFile(bytes: Uint8Array, name: string): Promise<PdfFile> {
  return {
    id: 'x', name, size: bytes.length, status: 'ready', pages: 1,
    file: new File([bytes as BlobPart], name, { type: 'application/pdf' }), bytes
  } as unknown as PdfFile
}

async function normalDoc(): Promise<PdfFile> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const p = doc.addPage([595, 842])
  p.drawText('Hello world', { x: 40, y: 780, size: 12, font })
  const bytes = await doc.save()
  return toPdfFile(bytes as Uint8Array, 'normal.pdf')
}

describe('inspectPdf — benign files', () => {
  it('reports an ordinary document as low risk', async () => {
    const r = await inspectPdf(await normalDoc())
    expect(r.risk).toBe('clean')
    expect(r.verdict).toBe('Nothing suspicious found.')
    expect(r.findings.some((f) => f.severity === 'danger')).toBe(false)
    expect(r.externalUrls).toHaveLength(0)
  })

  it('reads the page count from a hand-built file', async () => {
    const r = await inspectPdf(await toPdfFile(benignRaw(), 'raw.pdf'))
    expect(r.pageCount).toBe(1)
  })
})

describe('inspectPdf — malicious and risky files', () => {
  it('flags a document-level JavaScript name tree as danger', async () => {
    const bytes = buildRawPdf([
      `<< /Type /Catalog /Pages 2 0 R /Names 6 0 R >>`,
      `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`,
      CONTENT,
      `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`,
      `<< /JavaScript 7 0 R >>`,
      `<< /S /JavaScript /JS (app.alert\\(1\\)) >>`
    ])
    const r = await inspectPdf(await toPdfFile(bytes, 'invoice.pdf'))
    expect(r.risk).toBe('danger')
    expect(r.findings.some((f) => f.id === 'scripts')).toBe(true)
    expect(r.verdict).toContain('Treat with care')
  })

  it('flags a Launch action that can start an external program', async () => {
    const bytes = buildRawPdf([
      `<< /Type /Catalog /Pages 2 0 R /OpenAction 6 0 R >>`,
      `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`,
      CONTENT,
      `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`,
      `<< /S /Launch /F (calc.exe) >>`
    ])
    const r = await inspectPdf(await toPdfFile(bytes, 'report.pdf'))
    expect(r.findings.some((f) => f.id === 'launch')).toBe(true)
    expect(r.risk).toBe('danger')
  })

  it('collects external URIs from link annotations', async () => {
    const bytes = buildRawPdf([
      `<< /Type /Catalog /Pages 2 0 R >>`,
      `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R /Annots [6 0 R] >>`,
      CONTENT,
      `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`,
      `<< /Type /Annot /Subtype /Link /Rect [0 0 0 0] /A << /S /URI /URI (https://tracker.example/ping?id=42) >> >>`
    ])
    const r = await inspectPdf(await toPdfFile(bytes, 'link.pdf'))
    expect(r.externalUrls).toContain('https://tracker.example/ping?id=42')
    const f = r.findings.find((x) => x.id === 'external')
    expect(f).toBeDefined()
    expect(f!.severity).toBe('caution')
    expect(r.risk).toBe('caution')
  })

  it('flags embedded file attachments', async () => {
    const bytes = buildRawPdf([
      `<< /Type /Catalog /Pages 2 0 R /Names 6 0 R >>`,
      `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`,
      CONTENT,
      `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`,
      `<< /EmbeddedFiles << /Names [(payload) 7 0 R] >> >>`,
      `<< /Type /Filespec /F (payload.exe) >>`
    ])
    const r = await inspectPdf(await toPdfFile(bytes, 'attach.pdf'))
    expect(r.findings.some((f) => f.id === 'attachments')).toBe(true)
  })

  it('flags a non-embedded font', async () => {
    const bytes = buildRawPdf([
      `<< /Type /Catalog /Pages 2 0 R >>`,
      `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`,
      CONTENT,
      `<< /Type /Font /Subtype /Type1 /BaseFont /SomeLicensedFont /FontDescriptor 6 0 R >>`,
      `<< /Type /FontDescriptor /FontName /SomeLicensedFont /Flags 32 >>`
    ])
    const r = await inspectPdf(await toPdfFile(bytes, 'fonts.pdf'))
    expect(r.fonts.some((f) => f.name === 'SomeLicensedFont' && !f.embedded)).toBe(true)
    expect(r.findings.some((f) => f.id === 'fonts')).toBe(true)
  })
})

describe('inspectPdf — robustness', () => {
  it('does not throw on data that is not a PDF', async () => {
    const bytes = new TextEncoder().encode('this is definitely not a pdf at all')
    const r = await inspectPdf(await toPdfFile(bytes, 'fake.pdf'))
    expect(r).toBeDefined()
    expect(r.findings.some((f) => f.id === 'unreadable')).toBe(true)
  })

  it('handles a deeply nested structure without blowing the stack', async () => {
    let nested = `<< /A 7 0 R >>`
    const objects = [
      `<< /Type /Catalog /Pages 2 0 R /AA 6 0 R >>`,
      `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`,
      CONTENT,
      `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`,
      nested
    ]
    // Chain 40 more objects into the additional-actions tree.
    for (let i = 0; i < 40; i++) {
      objects.push(`<< /A ${8 + i} 0 R >>`)
    }
    for (let i = 0; i < 39; i++) {
      objects[6 + i] = `<< /A ${8 + i} 0 R >>`
    }
    const r = await inspectPdf(await toPdfFile(buildRawPdf(objects), 'deep.pdf'))
    expect(r).toBeDefined()
  }, 15000)
})
