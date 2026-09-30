import { describe, it, expect } from 'vitest'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { outputToPdfFile, CONTINUE_SUGGESTIONS } from './outputToFile'
import type { ProcessedOutput } from '../types'

async function makePdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([300, 300])
    p.drawText(`page ${i + 1}`, { x: 20, y: 150, size: 12, font })
  }
  return doc.save()
}

function output(name: string, bytes: Uint8Array): ProcessedOutput {
  return { id: 'out-1', name, bytes, type: 'application/pdf' }
}

describe('outputToPdfFile', () => {
  it('rebuilds a PdfFile with the correct page count', async () => {
    const bytes = await makePdf(4)
    const file = await outputToPdfFile(output('result.pdf', bytes))
    expect(file.name).toBe('result.pdf')
    expect(file.pages).toBe(4)
    expect(file.size).toBe(bytes.byteLength)
    expect(file.status).toBe('ready')
  })

  it('re-reads the page count instead of trusting a stale source count', async () => {
    // A 7-page result: the caller must not be able to pass through a stale
    // page count, because crop/split/OCR all index pages by this number.
    const file = await outputToPdfFile(output('seven.pdf', await makePdf(7)))
    expect(file.pages).toBe(7)
  })

  it('produces a File that can be re-opened by a downstream tool', async () => {
    const file = await outputToPdfFile(output('chain.pdf', await makePdf(2)))
    const reloaded = await PDFDocument.load(await file.file.arrayBuffer())
    expect(reloaded.getPageCount()).toBe(2)
  })

  it('handles a single-page result', async () => {
    const file = await outputToPdfFile(output('one.pdf', await makePdf(1)))
    expect(file.pages).toBe(1)
  })

  it('does not throw on a non-PDF output', async () => {
    const text = new TextEncoder().encode('<html>not a pdf</html>')
    const file = await outputToPdfFile({ id: 'x', name: 'page.html', bytes: text, type: 'text/html' })
    expect(file.pages).toBe(1)
    expect(file.name).toBe('page.html')
  })
})

describe('CONTINUE_SUGGESTIONS', () => {
  it('only references tools that exist', () => {
    const valid = new Set([
      'dashboard', 'help', 'split', 'merge', 'organize', 'convert', 'scan', 'edit',
      'security', 'forms', 'stamps', 'compress', 'crop', 'repair', 'meta', 'batchScan',
      'founder', 'guide', 'guides', 'legal'
    ])
    for (const [from, list] of Object.entries(CONTINUE_SUGGESTIONS)) {
      expect(valid.has(from), `source tool "${from}" is not a real ToolId`).toBe(true)
      for (const s of list) {
        expect(valid.has(s.tool), `"${from}" suggests unknown tool "${s.tool}"`).toBe(true)
      }
    }
  })

  it('never suggests the tool you are already in', () => {
    for (const [from, list] of Object.entries(CONTINUE_SUGGESTIONS)) {
      for (const s of list) {
        expect(s.tool, `${from} suggests itself`).not.toBe(from)
      }
    }
  })
})

describe('carrying a locked PDF into the next tool', () => {
  it('records that the bytes are encrypted, rather than reporting a page count', async () => {
    // Reading a locked PDF fails, and that failure used to be swallowed into
    // "assume one page, assume it's fine". The result then travelled into the
    // next tool looking like an open document — so the Protect screen called it
    // unlocked and never mentioned it needed a password.
    const { protectPdf } = await import('./pdfSecurity')
    const { makeSamplePdf, toPdfFile } = await import('../testFixtures')

    const locked = await protectPdf(toPdfFile(await makeSamplePdf({ name: 'secret', pages: 2 }), 'secret.pdf'), 'correct-horse')
    const carried = await outputToPdfFile(locked)

    expect(carried.encrypted).toBe(true)
    expect(carried.pages).toBe(1)
    // Still carried, not refused: the user can still open and unlock it.
    expect(carried.bytes?.byteLength ?? 0).toBe(locked.bytes.byteLength)
  })

  it('leaves an ordinary PDF marked as not encrypted', async () => {
    const { makeSamplePdf, toPdfFile } = await import('../testFixtures')
    const plain = toPdfFile(await makeSamplePdf({ name: 'plain', pages: 3 }), 'plain.pdf')
    const carried = await outputToPdfFile({
      id: 'x', name: 'plain.pdf', bytes: plain.bytes as Uint8Array, type: 'application/pdf',
    })
    expect(carried.encrypted).toBeFalsy()
    expect(carried.pages).toBe(3)
  })
})
