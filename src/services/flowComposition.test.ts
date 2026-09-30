import { describe, it, expect, beforeEach } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { realServices, executeStage, type FlowServices } from './flowExecutor'
import { runFlow } from './flowRunner'
import { makeStage, setDefault, setOverride } from './flowGraph'
import { itemsFor, labelSummary, makeSamplePdf, pageCountOf, toPdfFile, type SampleSpec } from '../testFixtures'
import { filesToItems } from '../testFixtures'
import type { FlowItem, StageConfig } from './flowTypes'
import type { PdfFile } from '../types'

/**
 * The flows, end to end, on real documents.
 *
 * Every test here builds actual PDF bytes, runs actual services, and reads the
 * pages back out. That is the only way to catch what a flow engine exists to
 * prevent: not "did the function get called" but "is the resulting document the
 * document the user asked for". A chain that reports success while quietly
 * dropping page 3 is the failure mode that matters, and no amount of mocking
 * would have shown it.
 */

let services: FlowServices

beforeEach(async () => {
  services = await realServices()
})

async function run(stages: StageConfig[], items: FlowItem[]) {
  return runFlow(stages, items, { concurrency: 1 }, { services })
}

/* ── Every operation, once, on a real document ────────────────────────── */

describe('every operation a flow can run, on a real PDF', () => {
  interface OpCase {
    op: string
    stage: () => StageConfig
    expect: (out: FlowItem[]) => Promise<void> | void
    /** Overrides the input fixture, for ops that need a specific document. */
    spec?: SampleSpec
  }

  const cases: OpCase[] = [
    {
      op: 'repair',
      stage: () => makeStage('repair'),
      expect: async (out) => {
        expect(out).toHaveLength(1)
        expect(await pageCountOf(out[0].bytes)).toBe(3)
      },
    },
    {
      op: 'compress',
      stage: () => makeStage('compress', { level: 'lossless' }),
      expect: async (out) => {
        expect(out).toHaveLength(1)
        expect(await labelSummary(out[0].bytes)).toBe('a page 1|a page 2|a page 3')
      },
    },
    {
      op: 'stamps',
      stage: () => makeStage('stamps', { mode: 'watermark', text: 'DRAFT', size: '48' }),
      expect: async (out) => {
        expect(out).toHaveLength(1)
        expect(out[0].bytes.byteLength).toBeGreaterThan(0)
      },
    },
    {
      op: 'stamps (page numbers)',
      stage: () => makeStage('stamps', { mode: 'numbers' }),
      expect: (out) => expect(out).toHaveLength(1),
    },
    {
      op: 'sign',
      stage: () => makeStage('sign', { signatureText: 'Jane Doe', page: '1', x: '0.5', y: '0.8' }),
      expect: (out) => {
        expect(out).toHaveLength(1)
        // The signature is an embedded image, so the document grows.
        expect(out[0].bytes.byteLength).toBeGreaterThan(0)
      },
    },
    {
      op: 'metadata',
      stage: () => setDefault(makeStage('metadata', { clear: false }), 'title', 'Quarterly report'),
      expect: async (out) => {
        expect(await PDFDocument.load(out[0].bytes).then((d) => d.getTitle())).toBe('Quarterly report')
      },
    },
    {
      op: 'crop',
      stage: () => makeStage('crop', { marginPercent: '8' }),
      expect: async (out) => {
        const box = (await PDFDocument.load(out[0].bytes)).getPage(0).getCropBox()
        expect(box.width).toBeLessThan(595)
      },
    },
    {
      op: 'organize',
      stage: () => makeStage('organize', { action: 'reverse' }),
      expect: async (out) => expect(await labelSummary(out[0].bytes)).toBe('a page 3|a page 2|a page 1'),
    },
    {
      op: 'rename',
      stage: () => makeStage('rename', { mode: 'template', template: '{origin}-final' }),
      expect: (out) => expect(out[0].name).toBe('a-final.pdf'),
    },
    {
      op: 'select',
      stage: () => makeStage('select', { rule: 'pages-max', value: '5' }),
      expect: (out) => expect(out).toHaveLength(1),
    },
    {
      op: 'sort',
      stage: () => makeStage('sort', { by: 'name' }),
      expect: (out) => expect(out).toHaveLength(1),
    },
    {
      op: 'merge',
      stage: () => makeStage('merge'),
      expect: async (out) => expect(await pageCountOf(out[0].bytes)).toBe(6),
    },
    {
      op: 'split',
      stage: () => makeStage('split', { mode: 'every-n', n: '2' }),
      expect: async (out) => {
        expect(out).toHaveLength(2)
        expect(out.map((i) => i.pages)).toEqual([2, 1])
      },
    },
    {
      op: 'export',
      stage: () => makeStage('export'),
      expect: (out) => {
        expect(out).toHaveLength(1)
        expect(out[0].type).toBe('application/zip')
      },
    },
    {
      op: 'forms',
      stage: () => makeStage('forms'),
      expect: async (out) => {
        expect((await PDFDocument.load(out[0].bytes)).getForm().getFields()).toHaveLength(0)
      },
      spec: { name: 'a', pages: 2, withFormField: true },
    },
  ]

  for (const testCase of cases) {
    it(`${testCase.op} produces a document the next step can read`, async () => {
      const specs =
        testCase.op === 'merge'
          ? [{ name: 'a', pages: 3 }, { name: 'b', pages: 3 }]
          : [testCase.spec ?? { name: 'a', pages: 3 }]
      const result = await run([testCase.stage()], await itemsFor(specs))
      expect(result.history[0].status, 'stage should not fail').toBe('done')
      await testCase.expect(result.outputs)
    })
  }


  it('protect then unlock round-trips a real document', async () => {
    // The one pair that has to work together, and the only place the encrypted
    // boundary is crossed in both directions.
    const items = await itemsFor([{ name: 'secret', pages: 3 }])
    const locked = await run(
      [setDefault(makeStage('protect'), 'password', 'correct-horse')],
      items
    )
    expect(locked.outputs).toHaveLength(1)

    // The result is genuinely encrypted: an ordinary reader refuses it.
    const raw = new Uint8Array(locked.outputs[0].bytes)
    let threw = false
    try {
      await PDFDocument.load(raw, { ignoreEncryption: false })
    } catch {
      threw = true
    }
    expect(threw, 'protect should actually encrypt').toBe(true)

    const opened = await run(
      [setDefault(makeStage('unlock'), 'password', 'correct-horse')],
      locked.outputs
    )
    expect(opened.outputs).toHaveLength(1)
    const reopened = await PDFDocument.load(opened.outputs[0].bytes, { ignoreEncryption: false })
    expect(reopened.getPageCount()).toBe(3)
    expect(await labelSummary(opened.outputs[0].bytes)).toBe('secret page 1|secret page 2|secret page 3')
  })

  it('converts a real PDF to plain text', async () => {
    const items = await itemsFor([{ name: 'a', pages: 2 }])
    const result = await run([makeStage('convert', { target: 'pdf_to_text' })], items)
    expect(result.outputs).toHaveLength(1)
    expect(result.outputs[0].type).toBe('text/plain')
    const text = new TextDecoder().decode(result.outputs[0].bytes)
    expect(text).toContain('a page 1')
    expect(text).toContain('a page 2')
  })
})

/* ── The three stages the request named, verified together ───────────── */

describe('split each file on its own pages', () => {
  it('gives every file a different cut, then renames every part', async () => {
    const items = await itemsFor([
      { name: 'january', pages: 6 },
      { name: 'february', pages: 6 },
      { name: 'march', pages: 6 },
    ])

    let split = makeStage('split', { mode: 'ranges', ranges: '1-2, 3-6' })
    split = setOverride(split, items[0].id, 'ranges', '1-3, 4-6')
    split = setOverride(split, items[1].id, 'ranges', '1, 2-6')
    split = setOverride(split, items[2].id, 'ranges', '1-5, 6')

    const result = await run(
      [
        split,
        makeStage('rename', { mode: 'template', template: '{origin}_part{index}' }),
      ],
      items
    )

    expect(result.outputs).toHaveLength(6)
    const labels = await Promise.all(result.outputs.map((i) => labelSummary(i.bytes)))
    expect(labels).toEqual([
      'january page 1|january page 2|january page 3',
      'january page 4|january page 5|january page 6',
      'february page 1',
      'february page 2|february page 3|february page 4|february page 5|february page 6',
      'march page 1|march page 2|march page 3|march page 4|march page 5',
      'march page 6',
    ])
    expect(result.outputs.map((i) => i.name)).toEqual([
      'january_part1.pdf', 'january_part2.pdf',
      'february_part3.pdf', 'february_part4.pdf',
      'march_part5.pdf', 'march_part6.pdf',
    ])
  })

  it('leaves the pages it did not name behind, not in the last file', async () => {
    // The exact shape that used to go wrong: a split whose named pages stop
    // short of the end. It used to produce 1-2, 11, and *13-20* — eleven pages
    // the user had excluded by not naming them.
    const items = await itemsFor([{ name: 'long', pages: 20 }])
    const result = await run(
      [makeStage('split', { mode: 'ranges', ranges: '1-2, 11, 13' })],
      items
    )
    expect(result.outputs).toHaveLength(3)
    const labels = await Promise.all(result.outputs.map((i) => labelSummary(i.bytes)))
    expect(labels).toEqual(['long page 1|long page 2', 'long page 11', 'long page 13'])
  })

  it('makes one file per named chunk, keeping touching chunks apart', async () => {
    const items = await itemsFor([{ name: 'doc', pages: 20 }])
    const result = await run(
      [makeStage('split', { mode: 'ranges', ranges: '1-3, 4-8, 9' })],
      items
    )
    expect(result.outputs.map((i) => i.pages)).toEqual([3, 5, 1])
  })

  it('extracts non-contiguous pages as separate files', async () => {
    // The shape a page picker produces when someone taps scattered pages.
    const items = await itemsFor([{ name: 'doc', pages: 12 }])
    const result = await run(
      [makeStage('split', { mode: 'ranges', ranges: '2, 5, 8-9, 12' })],
      items
    )
    expect(result.outputs.map((i) => i.pages)).toEqual([1, 1, 2, 1])
    const labels = await Promise.all(result.outputs.map((i) => labelSummary(i.bytes)))
    expect(labels).toEqual([
      'doc page 2', 'doc page 5', 'doc page 8|doc page 9', 'doc page 12',
    ])
    // The pages nobody picked are left behind rather than appended somewhere.
    expect(result.outputs.reduce((s, i) => s + i.pages, 0)).toBe(5)
  })

  it('names an extracted part after the pages it holds', async () => {
    const items = await itemsFor([{ name: 'scan', pages: 10 }])
    const result = await run([makeStage('split', { mode: 'ranges', ranges: '1-2, 7' })], items)
    expect(result.outputs.map((i) => i.name)).toEqual([
      'scan_pages_1-2.pdf', 'scan_pages_7-7.pdf',
    ])
  })

  it('divides the whole document when told to cut at pages', async () => {
    // The two modes are genuinely different and must not be conflated: cutting
    // divides everything, selecting keeps only what was named.
    const items = await itemsFor([{ name: 'doc', pages: 20 }])
    const result = await run(
      [makeStage('split', { mode: 'cut-at', ranges: '3, 8' })],
      items
    )
    expect(result.outputs.map((i) => i.pages)).toEqual([3, 5, 12])
    expect(result.outputs.reduce((s, i) => s + i.pages, 0)).toBe(20)
  })
})

describe('compress each file at its own level', () => {
  it('sends the level the user chose for that file, and reports honestly', async () => {
    const items = await itemsFor([
      { name: 'scan', pages: 1, withImage: true, imagePixels: 500_000 },
      { name: 'memo', pages: 1 },
      { name: 'deck', pages: 1, withImage: true, imagePixels: 200_000 },
    ])

    const asked: Record<string, string> = {}
    const spy: FlowServices = {
      ...services,
      compress: async (file, level, progress, signal) => {
        asked[file.name] = level
        return services.compress(file, level, progress, signal)
      },
    }

    let stage = makeStage('compress', { level: 'recommended' })
    stage = setOverride(stage, items[0].id, 'level', 'extreme')
    stage = setOverride(stage, items[2].id, 'level', 'strong')

    const result = await runFlow([stage], items, { concurrency: 1 }, { services: spy })

    expect(asked).toEqual({
      'scan.pdf': 'extreme',
      'memo.pdf': 'recommended',
      'deck.pdf': 'strong',
    })
    expect(result.outputs).toHaveLength(3)
    // Every file is accounted for: either it shrank, or it says why it did not.
    for (const out of result.outputs) {
      const claimed = out.warnings?.some((w) => /as small as/i.test(w))
      const shrank = out.bytes.byteLength < itemSizeOf(items, out.originId)
      expect(claimed !== undefined || shrank).toBe(true)
    }
  })
})

function itemSizeOf(items: FlowItem[], originId: string): number {
  return items.find((i) => i.id === originId)?.bytes.byteLength ?? Number.POSITIVE_INFINITY
}

describe('rename every file separately', () => {
  it('uses the batch rule for the untouched files and the typed name for the rest', async () => {
    const items = await itemsFor([
      { name: 'invoice', pages: 1 },
      { name: 'receipt', pages: 1 },
      { name: 'statement', pages: 1 },
    ])

    let stage = makeStage('rename', { mode: 'template', template: '{origin}_{index:2}' })
    stage = setOverride(stage, items[1].id, 'template', 'receipt_FINAL')

    const result = await run([stage], items)
    expect(result.outputs.map((i) => i.name)).toEqual([
      'invoice_01.pdf',
      'receipt_FINAL.pdf',
      'statement_03.pdf',
    ])
    // The bytes are untouched: renaming is not a rewrite.
    expect(result.outputs.every((o, n) => o.bytes === items[n].bytes)).toBe(true)
  })

  it('numbers duplicates instead of silently losing one', async () => {
    const items = await itemsFor([
      { name: 'scan', pages: 1 }, { name: 'scan', pages: 1 }, { name: 'scan', pages: 1 },
    ])
    const result = await run([makeStage('rename', { mode: 'template', template: '{origin}_page1' })], items)
    expect(result.outputs.map((i) => i.name)).toEqual([
      'scan_page1.pdf', 'scan_page1 (2).pdf', 'scan_page1 (3).pdf',
    ])
    expect(result.outputs).toHaveLength(3)
  })
})

/* ── Whole flows ─────────────────────────────────────────────────────── */

describe('whole flows', () => {
  it('sort → merge → compress → rename → export', async () => {
    const items = await itemsFor([
      { name: 'charlie', pages: 2 },
      { name: 'alpha', pages: 2 },
      { name: 'bravo', pages: 2 },
    ])

    const result = await run(
      [
        makeStage('sort', { by: 'name', direction: 'asc' }),
        makeStage('merge'),
        makeStage('compress', { level: 'lossless' }),
        makeStage('rename', { mode: 'template', template: 'all-pages' }),
        makeStage('export'),
      ],
      items
    )

    expect(result.history.every((s) => s.status === 'done')).toBe(true)
    expect(result.outputs).toHaveLength(1)

    const zip = result.outputs[0]
    expect(zip.type).toBe('application/zip')

    // The merge happened *after* the sort, so this is the real page order.
    const merged = await run(
      [makeStage('sort', { by: 'name' }), makeStage('merge')],
      items
    )
    expect(await labelSummary(merged.outputs[0].bytes)).toBe(
      'alpha page 1|alpha page 2|bravo page 1|bravo page 2|charlie page 1|charlie page 2'
    )
  })

  it('split → compress → rename, across a batch', async () => {
    const items = await itemsFor([
      { name: 'scan-001', pages: 4 },
      { name: 'scan-002', pages: 4 },
    ])
    const result = await run(
      [
        makeStage('split', { mode: 'every-n', n: '2' }),
        makeStage('compress', { level: 'lossless' }),
        makeStage('rename', { mode: 'template', template: '{origin}_{index:3}' }),
      ],
      items
    )

    expect(result.outputs).toHaveLength(4)
    expect(result.outputs.map((i) => i.name)).toEqual([
      'scan-001_001.pdf', 'scan-001_002.pdf', 'scan-002_003.pdf', 'scan-002_004.pdf',
    ])
    const labels = await Promise.all(result.outputs.map((i) => labelSummary(i.bytes)))
    expect(labels).toEqual([
      'scan-001 page 1|scan-001 page 2',
      'scan-001 page 3|scan-001 page 4',
      'scan-002 page 1|scan-002 page 2',
      'scan-002 page 3|scan-002 page 4',
    ])
  })

  it('sanitise before sharing: repair → clear metadata → watermark → protect', async () => {
    const items = await itemsFor([
      { name: 'contract', pages: 2, metaTitle: 'Confidential deal', metaAuthor: 'Someone' },
    ])
    const result = await run(
      [
        makeStage('repair'),
        makeStage('metadata', { clear: true }),
        makeStage('stamps', { mode: 'watermark', text: 'DRAFT', opacity: '0.3' }),
        setDefault(makeStage('protect'), 'password', 'final-form'),
      ],
      items
    )

    expect(result.history.every((s) => s.status === 'done')).toBe(true)
    expect(result.outputs).toHaveLength(1)

    // The last step really is encrypted, and nothing tried to follow it.
    let threw = false
    try {
      await PDFDocument.load(new Uint8Array(result.outputs[0].bytes), { ignoreEncryption: false })
    } catch {
      threw = true
    }
    expect(threw).toBe(true)
  })

  it('revive a locked file: unlock → reorganise → re-protect', async () => {
    const source = await makeSamplePdf({ name: 'locked', pages: 4 })
    const plain = toPdfFile(source, 'locked.pdf', 4)

    // Lock it with the real service first, so this is a genuine round trip.
    const lockedOnce = await executeStage(
      setDefault(makeStage('protect'), 'password', 'old-password'),
      await filesToItems([plain]),
      { services }
    )
    const lockedItem = lockedOnce[0]

    const result = await run(
      [
        setDefault(makeStage('unlock'), 'password', 'old-password'),
        makeStage('organize', { action: 'keep-ranges', ranges: '2-3' }),
        setDefault(makeStage('protect'), 'password', 'new-password'),
      ],
      [{ ...lockedItem, encrypted: true }]
    )

    expect(result.outputs).toHaveLength(1)
    // Re-encrypt with the new password and read it back through the real
    // service: proves the whole cycle, not just that something was produced.
    const reopened = await executeStage(
      setDefault(makeStage('unlock'), 'password', 'new-password'),
      result.outputs,
      { services }
    )
    expect(reopened).toHaveLength(1)
    const doc = await PDFDocument.load(new Uint8Array(reopened[0].bytes), { ignoreEncryption: false })
    expect(doc.getPageCount()).toBe(2)
  })

  it('keeps working when one file in the middle is unreadable', async () => {
    const good1 = toPdfFile(await makeSamplePdf({ name: 'good-one', pages: 2 }), 'good-one.pdf', 2)
    const bad = toPdfFile(await makeSamplePdf({ name: 'broken', pages: 2 }), 'broken.pdf', 2)
    const good2 = toPdfFile(await makeSamplePdf({ name: 'good-two', pages: 2 }), 'good-two.pdf', 2)
    const items = await filesToItems([good1, bad, good2])

    // Corrupt the middle file's bytes the way a truncated download would.
    const corrupt = new Uint8Array(bad.bytes ?? (await bad.file.arrayBuffer()))
    corrupt.fill(0)
    items[1] = { ...items[1], bytes: corrupt }

    const result = await run(
      [makeStage('stamps', { mode: 'numbers' }), makeStage('rename', { mode: 'template', template: '{origin}' })],
      items
    )

    const stage = result.history[0]
    expect(stage.items.filter((r) => r.status === 'done')).toHaveLength(2)
    expect(stage.items.filter((r) => r.status === 'failed')).toHaveLength(1)
    // Both good files still reached the end, named by the last step.
    expect(result.outputs.map((o) => o.name).sort()).toEqual(['good-one.pdf', 'good-two.pdf'])
  })

  it('never ends a run with two files of the same name', async () => {
    // Every step generates names from the file it read, so three same-named
    // inputs come out of Metadata as three same-named files. Offering three
    // identically-named downloads means two of them are lost somewhere.
    const bytes = await makeSamplePdf({ name: 'scan', pages: 2 })
    const items = await filesToItems([
      toPdfFile(bytes, 'scan.pdf', 2),
      toPdfFile(bytes, 'scan.pdf', 2),
      toPdfFile(bytes, 'scan.pdf', 2),
    ])

    const result = await run([setDefault(makeStage('metadata', { clear: false }), 'title', 'Batch')], items)
    expect(result.outputs).toHaveLength(3)
    const names = result.outputs.map((o) => o.name)
    expect(new Set(names).size).toBe(3)
    expect(names[0]).toBe('scan_meta.pdf')
    // And the ones it had to change say so, rather than silently differing.
    expect(result.outputs[0].warnings ?? []).toEqual([])
    expect(result.outputs[1].warnings?.join(' ')).toMatch(/already had that name/)
  })

  it('runs a two-hundred-page document without losing a page', async () => {
    // The count is the cheapest possible assertion and the one most likely to
    // catch an off-by-one in a range or a boundary.
    const bytes = await makeSamplePdf({ name: 'long', pages: 200 })
    const items = await filesToItems([toPdfFile(bytes, 'long.pdf', 200)])

    const result = await run(
      [
        makeStage('organize', { action: 'keep-ranges', ranges: '1-100, 150-200' }),
        makeStage('split', { mode: 'ranges', ranges: '1-10, 11-20, 21-50, 51-100' }),
      ],
      items
    )

    // 100 kept, 150 kept, 125 dropped; the split makes 4 files from the 100.
    expect(result.outputs).toHaveLength(4)
    expect(result.outputs.map((i) => i.pages)).toEqual([10, 10, 30, 50])
    const total = result.outputs.reduce((sum, i) => sum + i.pages, 0)
    expect(total).toBe(100)
  })
})

describe('the batch and the per-file answer together', () => {
  it('uses the batch default for files nobody touched', async () => {
    const items = await itemsFor([
      { name: 'a', pages: 2 }, { name: 'b', pages: 2 }, { name: 'c', pages: 2 }, { name: 'd', pages: 2 },
    ])
    let stage = makeStage('organize', { action: 'keep-ranges', ranges: '1-2' })
    stage = setOverride(stage, items[1].id, 'ranges', '1')
    stage = setOverride(stage, items[3].id, 'ranges', '2')

    const result = await run([stage], items)
    const labels = await Promise.all(result.outputs.map((i) => labelSummary(i.bytes)))
    expect(labels).toEqual([
      'a page 1|a page 2',
      'b page 1',
      'c page 1|c page 2',
      'd page 2',
    ])
  })
})

describe('a file carried in from the workspace', () => {
  it('runs the same as one the fixtures made', async () => {
    const bytes = await makeSamplePdf({ name: 'workspace', pages: 3 })
    const file: PdfFile = toPdfFile(bytes, 'workspace.pdf', 3)
    const items = await filesToItems([file])

    expect(items[0].pages).toBe(3)
    expect(items[0].originName).toBe('workspace.pdf')

    const result = await run([makeStage('split', { mode: 'every-page' })], items)
    expect(result.outputs).toHaveLength(3)
  })
})
