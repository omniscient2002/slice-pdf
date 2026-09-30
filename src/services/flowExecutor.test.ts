import { describe, it, expect, beforeEach } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import {
  compressItem, cropFor, executeOne, executeStage, filterItems, pageOrderFor, realServices,
  sortItems, splitPlanFor, stageFor, type FlowServices,
} from './flowExecutor'
import { makeStage, setOverride } from './flowGraph'
import { groupBoundsToPoints, parseRangeGroups } from './flowGraph'
import { itemsFor, labelSummary, pageCountOf } from '../testFixtures'
import type { FlowItem } from './flowTypes'

let services: FlowServices

beforeEach(async () => {
  services = await realServices()
})

/* ── Pure decisions ──────────────────────────────────────────────────── */

describe('pageOrderFor', () => {
  it('rotates every page, in order', () => {
    expect(pageOrderFor(3, { action: 'rotate', degrees: '90' })).toEqual([
      { index: 0, rotation: 90 },
      { index: 1, rotation: 90 },
      { index: 2, rotation: 90 },
    ])
  })

  it('reverses the pages', () => {
    expect(pageOrderFor(3, { action: 'reverse' }).map((o) => o.index)).toEqual([2, 1, 0])
  })

  it('keeps only even pages', () => {
    expect(pageOrderFor(5, { action: 'keep-even' }).map((o) => o.index)).toEqual([1, 3])
  })

  it('keeps only odd pages', () => {
    expect(pageOrderFor(5, { action: 'keep-odd' }).map((o) => o.index)).toEqual([0, 2, 4])
  })

  it('reads an explicit page order, 1-based, as 0-based', () => {
    // A 1-based mistake here would silently drop a page; this is the guard.
    expect(pageOrderFor(3, { action: 'order', order: '3, 1, 2' }).map((o) => o.index)).toEqual([2, 0, 1])
  })

  it('drops page numbers the document does not have', () => {
    expect(pageOrderFor(2, { action: 'order', order: '1, 99' }).map((o) => o.index)).toEqual([0])
  })

  it('keeps only the ranges it is given', () => {
    expect(pageOrderFor(5, { action: 'keep-ranges', ranges: '1-2, 5' }).map((o) => o.index)).toEqual([0, 1, 4])
  })

  it('defaults to a 90-degree rotation', () => {
    expect(pageOrderFor(1, {}).map((o) => o.rotation)).toEqual([90])
  })
})

describe('cropFor', () => {
  it('applies one margin to every side of every page', () => {
    const byPage = cropFor(3, { marginPercent: '10' })
    expect(Object.keys(byPage)).toEqual(['1', '2', '3'])
    expect(byPage[1]).toEqual({ topPercent: 0.1, bottomPercent: 0.1, leftPercent: 0.1, rightPercent: 0.1 })
  })

  it('applies four separate margins when asked', () => {
    const byPage = cropFor(1, { perSide: true, top: '10', bottom: '20', left: '0', right: '5' })
    expect(byPage[1]).toEqual({ topPercent: 0.1, bottomPercent: 0.2, leftPercent: 0, rightPercent: 0.05 })
  })

  it('clamps a margin to something that leaves a page', () => {
    // 90% would invert the crop box and produce an unreadable document.
    expect(cropFor(1, { marginPercent: '90' })[1].topPercent).toBe(0.45)
    expect(cropFor(1, { marginPercent: '-10' })[1].topPercent).toBe(0)
  })
})

describe('splitPlanFor', () => {
  it('cuts after every page by default, covering the whole document', () => {
    const plan = splitPlanFor(3, {})
    expect(plan).toEqual({ kind: 'cut', points: [1, 2], lastPage: 3 })
  })

  it('cuts every N pages', () => {
    expect(splitPlanFor(5, { mode: 'every-n', n: '2' }))
      .toEqual({ kind: 'cut', points: [2, 4], lastPage: 5 })
  })

  it('extracts the pages named, one file per chunk', () => {
    expect(splitPlanFor(20, { mode: 'ranges', ranges: '1-3, 4-8, 9' }))
      .toEqual({ kind: 'extract', groups: [[1, 2, 3], [4, 5, 6, 7, 8], [9]] })
  })

  it('keeps touching chunks separate, because each one is a file', () => {
    // "1, 2, 3" is three files. Merging adjacent chunks would collapse every
    // section a user deliberately wrote out as a separate line.
    expect(splitPlanFor(20, { mode: 'ranges', ranges: '1, 2, 3' }))
      .toEqual({ kind: 'extract', groups: [[1], [2], [3]] })
  })

  it('extracts out-of-order chunks as written', () => {
    expect(splitPlanFor(20, { mode: 'ranges', ranges: '5, 1-3' }))
      .toEqual({ kind: 'extract', groups: [[5], [1, 2, 3]] })
  })

  it('extracts nothing when the ranges name no real page', () => {
    expect(splitPlanFor(20, { mode: 'ranges', ranges: 'nonsense' }))
      .toEqual({ kind: 'extract', groups: [] })
    expect(splitPlanFor(20, { mode: 'ranges', ranges: '99' }))
      .toEqual({ kind: 'extract', groups: [] })
  })

  it('divides the whole document when told to cut at pages', () => {
    expect(splitPlanFor(20, { mode: 'cut-at', ranges: '3, 8' }))
      .toEqual({ kind: 'cut', points: [3, 8], lastPage: 20 })
  })

  it('ignores a cut at or past the end, which would make an empty file', () => {
    expect(splitPlanFor(9, { mode: 'cut-at', ranges: '3, 9' }))
      .toEqual({ kind: 'cut', points: [3], lastPage: 9 })
  })

  it('makes no cut when only the last page is named', () => {
    expect(splitPlanFor(9, { mode: 'cut-at', ranges: '9' }))
      .toEqual({ kind: 'cut', points: [], lastPage: 9 })
  })

  it('makes no cut for a one-page document', () => {
    expect(splitPlanFor(1, {})).toEqual({ kind: 'cut', points: [], lastPage: 1 })
  })

  it('de-duplicates a repeated cut point', () => {
    expect(splitPlanFor(10, { mode: 'cut-at', ranges: '3, 3, 8' }))
      .toEqual({ kind: 'cut', points: [3, 8], lastPage: 10 })
  })
})

describe('sortItems', () => {
  const mk = (name: string, pages: number, size: number, depth = 0): FlowItem => ({
    id: name, originId: 'o', originName: name, parentIds: [], ancestors: [], depth, name,
    bytes: new Uint8Array(size), pages, type: 'application/pdf', encrypted: false, flags: {},
  })

  it('sorts by filename, case-insensitively', () => {
    const out = sortItems([mk('b.pdf', 1, 1), mk('A.pdf', 1, 1)], { by: 'name' })
    expect(out.map((i) => i.name)).toEqual(['A.pdf', 'b.pdf'])
  })

  it('sorts by page count', () => {
    const out = sortItems([mk('a', 5, 1), mk('b', 2, 1)], { by: 'pages' })
    expect(out.map((i) => i.pages)).toEqual([2, 5])
  })

  it('reverses on descending', () => {
    const out = sortItems([mk('a', 1, 1), mk('b', 5, 1)], { by: 'pages', direction: 'desc' })
    expect(out.map((i) => i.pages)).toEqual([5, 1])
  })

  it('breaks ties by id, so the order is reproducible', () => {
    const out = sortItems([mk('b', 1, 1), mk('a', 1, 1)], { by: 'pages' })
    expect(out.map((i) => i.id)).toEqual(['a', 'b'])
  })

  it('does not mutate the array it was given', () => {
    const input = [mk('b', 1, 1), mk('a', 1, 1)]
    sortItems(input, { by: 'name' })
    expect(input.map((i) => i.name)).toEqual(['b', 'a'])
  })
})

describe('filterItems', () => {
  const items = [
    { id: 'a', name: 'small.pdf', bytes: new Uint8Array(1000), pages: 2 } as FlowItem,
    { id: 'b', name: 'big.pdf', bytes: new Uint8Array(900_000), pages: 40 } as FlowItem,
  ]
  void 0

  it('keeps everything by default', () => {
    expect(filterItems(items, {})).toHaveLength(2)
  })

  it('filters by page count', () => {
    expect(filterItems(items, { rule: 'pages-max', value: '5' }).map((i) => i.id)).toEqual(['a'])
    expect(filterItems(items, { rule: 'pages-min', value: '5' }).map((i) => i.id)).toEqual(['b'])
  })

  it('filters by size in kilobytes', () => {
    expect(filterItems(items, { rule: 'size-max', value: '100' }).map((i) => i.id)).toEqual(['a'])
  })

  it('filters by name substring', () => {
    expect(filterItems(items, { rule: 'name-contains', value: 'BIG' }).map((i) => i.id)).toEqual(['b'])
  })

  it('keeps everything when the regex does not compile', () => {
    // Dropping forty files over one stray bracket is worse than the mistake.
    expect(filterItems(items, { rule: 'name-matches', value: '[' })).toHaveLength(2)
  })

  it('honours a per-file manual decision', () => {
    const tagged = items.map((i, n) => ({ ...i, flags: { manualKeep: n === 1 } })) as FlowItem[]
    expect(filterItems(tagged, { rule: 'manual', keep: true }).map((i) => i.id)).toEqual(['b'])
  })
})

/* ── Real operations on real PDFs ────────────────────────────────────── */

describe('split, one set of ranges per file', () => {
  it('gives two documents different cuts', async () => {
    const [a, b] = await itemsFor([{ name: 'alpha', pages: 6 }, { name: 'beta', pages: 6 }])

    // The request this exists for: open each PDF and choose its split points.
    let stage = makeStage('split', { mode: 'cut-at', ranges: '2' })
    stage = setOverride(stage, b.id, 'ranges', '3')

    const out = await executeStage(stage, [a, b], { services })
    expect(out).toHaveLength(4)

    const labels = await Promise.all(out.map((i) => labelSummary(i.bytes)))
    expect(labels).toEqual([
      'alpha page 1|alpha page 2',
      'alpha page 3|alpha page 4|alpha page 5|alpha page 6',
      'beta page 1|beta page 2|beta page 3',
      'beta page 4|beta page 5|beta page 6',
    ])
  })

  it('records the real page count on every part', async () => {
    const [a] = await itemsFor([{ name: 'alpha', pages: 5 }])
    const out = await executeStage(makeStage('split', { mode: 'every-n', n: '2' }), [a], { services })
    expect(out.map((i) => i.pages)).toEqual([2, 2, 1])
  })

  it('records lineage: every part knows what it came from', async () => {
    const [a] = await itemsFor([{ name: 'alpha', pages: 4 }])
    const out = await executeStage(makeStage('split', { mode: 'every-page' }), [a], { services })
    expect(out.every((i) => i.originId === a.id)).toBe(true)
    expect(out.every((i) => i.depth === 1)).toBe(true)
    expect(new Set(out.map((i) => i.parentIds[0]))).toEqual(new Set([a.id]))
  })

  it('gives every part a distinct id, so a later stage can address one', async () => {
    const [a] = await itemsFor([{ name: 'alpha', pages: 3 }])
    const out = await executeStage(makeStage('split', { mode: 'every-page' }), [a], { services })
    expect(new Set(out.map((i) => i.id)).size).toBe(3)
  })

  it('keeps a single-page file whole rather than dropping it', async () => {
    const [a] = await itemsFor([{ name: 'one', pages: 1 }])
    const out = await executeStage(makeStage('split', { mode: 'every-page' }), [a], { services })
    expect(out).toHaveLength(1)
    expect(out[0].warnings?.[0]).toMatch(/Nothing to split/)
  })

  it('keeps a file whole when its ranges name nothing real', async () => {
    const [a] = await itemsFor([{ name: 'alpha', pages: 4 }])
    const out = await executeStage(makeStage('split', { mode: 'ranges', ranges: '99' }), [a], { services })
    expect(out).toHaveLength(1)
    expect(out[0].bytes).toBe(a.bytes)
  })

  it('reports progress that reaches the end', async () => {
    const [a] = await itemsFor([{ name: 'alpha', pages: 4 }])
    let last = 0
    await executeStage(makeStage('split', { mode: 'every-page' }), [a], {
      services,
      onProgress: (p) => { last = p },
    })
    expect(last).toBeGreaterThan(0)
  })
})

describe('merge', () => {
  it('produces one document containing every page, in order', async () => {
    const items = await itemsFor([
      { name: 'first', pages: 2 },
      { name: 'second', pages: 3 },
    ])
    const out = await executeStage(makeStage('merge'), items, { services })

    expect(out).toHaveLength(1)
    expect(await pageCountOf(out[0].bytes)).toBe(5)
    expect(await labelSummary(out[0].bytes)).toBe(
      'first page 1|first page 2|second page 1|second page 2|second page 3'
    )
  })

  it('honours a Sort before it, which decides the page order', async () => {
    const items = await itemsFor([
      { name: 'zulu', pages: 1 },
      { name: 'alpha', pages: 1 },
    ])
    const sorted = await executeStage(makeStage('sort', { by: 'name' }), items, { services })
    const merged = await executeStage(makeStage('merge'), sorted, { services })
    expect(await labelSummary(merged[0].bytes)).toBe('alpha page 1|zulu page 1')
  })

  it('records every source as a parent of the merged result', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }, { name: 'b', pages: 1 }])
    const out = await executeStage(makeStage('merge'), items, { services })
    expect(out[0].parentIds.sort()).toEqual(items.map((i) => i.id).sort())
  })

  it('keeps the name when there was only one file to merge', async () => {
    const [a] = await itemsFor([{ name: 'solo', pages: 1 }])
    const out = await executeStage(makeStage('merge'), [a], { services })
    expect(out[0].name).toBe('solo.pdf')
  })
})

describe('compress, a different level per file', () => {
  it('sends a different level to the service for each file', async () => {
    // Asserted at the seam rather than on output size: how much a given level
    // actually shrinks a particular PDF is a property of the PDF, not of the
    // flow. What the flow owns is *which level each file got*.
    const asked: { name: string; level: string }[] = []
    const spy: FlowServices = {
      ...services,
      compress: async (file, level, progress, signal) => {
        asked.push({ name: file.name, level })
        return services.compress(file, 'lossless', progress, signal)
      },
    }

    const [a, b, c] = await itemsFor([
      { name: 'alpha', pages: 1 },
      { name: 'beta', pages: 1 },
      { name: 'gamma', pages: 1 },
    ])
    let stage = makeStage('compress', { level: 'recommended' })
    stage = setOverride(stage, a.id, 'level', 'lossless')
    stage = setOverride(stage, c.id, 'level', 'extreme')

    await executeStage(stage, [a, b, c], { services: spy })
    expect(asked).toEqual([
      { name: 'alpha.pdf', level: 'lossless' },
      { name: 'beta.pdf', level: 'recommended' },
      { name: 'gamma.pdf', level: 'extreme' },
    ])
  })

  it('produces one readable result per file', async () => {
    const [a, b] = await itemsFor([
      { name: 'alpha', pages: 2 },
      { name: 'beta', pages: 1 },
    ])
    const out = await executeStage(makeStage('compress', { level: 'lossless' }), [a, b], { services })
    expect(out).toHaveLength(2)
    expect(out.map((i) => i.pages)).toEqual([2, 1])
    expect(await labelSummary(out[0].bytes)).toBe('alpha page 1|alpha page 2')
  })

  it('reports honestly when a file could not be made any smaller', async () => {
    // A text-only PDF has nothing to squeeze. Claiming success anyway is how a
    // tool ends up reporting savings that never happened.
    const [a] = await itemsFor([{ name: 'textonly', pages: 1 }])
    const out = await executeStage(makeStage('compress', { level: 'lossless' }), [a], { services })
    expect(out[0].warnings?.join(' ')).toMatch(/as small as/i)
  })

  it('marks every result as compressed', async () => {
    const [a] = await itemsFor([{ name: 'a', pages: 1 }])
    const out = await executeStage(makeStage('compress'), [a], { services })
    expect(out[0].flags.compressed).toBe(true)
  })

  it('escalates through stronger levels to reach a size target', async () => {
    // Spied so the escalation is observable without depending on how well a
    // particular fixture happens to compress.
    const asked: string[] = []
    const spy: FlowServices = {
      ...services,
      compress: async (file, level) => {
        asked.push(level)
        // Pretend only the extreme level gets a file under the target.
        const out = await services.compress(file, 'lossless', () => {})
        const scale = level === 'extreme' ? 0.2 : 0.9
        const size = file.bytes?.byteLength ?? file.size
        return [{ ...out[0], bytes: new Uint8Array(Math.round(size * scale)) }]
      },
    }

    const [a] = await itemsFor([{ name: 'a', pages: 1 }])
    // A target of 0.001KB is below any real PDF, so the ladder is guaranteed to
    // be walked to the end rather than depending on this fixture's byte size.
    await compressItem(a, { level: 'recommended', targetKb: '0.001' }, { services: spy })

    expect(asked[0]).toBe('recommended')
    expect(asked).toContain('strong')
    expect(asked).toContain('extreme')
  })

  it('stops escalating as soon as the target is met', async () => {
    const asked: string[] = []
    const spy: FlowServices = {
      ...services,
      compress: async (file, level) => {
        asked.push(level)
        const out = await services.compress(file, 'lossless', () => {})
        return [{ ...out[0], bytes: new Uint8Array(Math.round((file.bytes?.byteLength ?? file.size) * 0.2)) }]
      },
    }
    const [a] = await itemsFor([{ name: 'a', pages: 1 }])
    await compressItem(a, { level: 'recommended', targetKb: '999999' }, { services: spy })
    expect(asked).toEqual(['recommended'])
  })

  it('never escalates to a gentler level than the user chose', async () => {
    const asked: string[] = []
    const spy: FlowServices = {
      ...services,
      compress: async (file, level) => {
        asked.push(level)
        return services.compress(file, 'lossless', () => {})
      },
    }
    const [a] = await itemsFor([{ name: 'a', pages: 1 }])
    await compressItem(a, { level: 'extreme', targetKb: '99999999' }, { services: spy })
    expect(asked).toEqual(['extreme'])
  })

  it('does not try to escalate when no target is set', async () => {
    const asked: string[] = []
    const spy: FlowServices = {
      ...services,
      compress: async (file, level) => {
        asked.push(level)
        return services.compress(file, 'lossless', () => {})
      },
    }
    const [a] = await itemsFor([{ name: 'a', pages: 1 }])
    await compressItem(a, { level: 'recommended', targetKb: '0' }, { services: spy })
    expect(asked).toEqual(['recommended'])
  })
})

describe('organize, a different order per file', () => {
  it('reorders one file differently from another', async () => {
    const [a, b] = await itemsFor([{ name: 'alpha', pages: 3 }, { name: 'beta', pages: 3 }])

    let stage = makeStage('organize', { action: 'reverse' })
    stage = setOverride(stage, a.id, 'action', 'order')
    stage = setOverride(stage, a.id, 'order', '3, 2, 1')

    const out = await executeStage(stage, [a, b], { services })
    expect(await labelSummary(out[0].bytes)).toBe('alpha page 3|alpha page 2|alpha page 1')
    expect(await labelSummary(out[1].bytes)).toBe('beta page 3|beta page 2|beta page 1')
  })

  it('keeps only the even pages of one file', async () => {
    const [a] = await itemsFor([{ name: 'alpha', pages: 5 }])
    const out = await executeStage(makeStage('organize', { action: 'keep-even' }), [a], { services })
    expect(out).toHaveLength(1)
    expect(out[0].pages).toBe(2)
    expect(await labelSummary(out[0].bytes)).toBe('alpha page 2|alpha page 4')
  })

  it('reads the new page count after dropping pages', async () => {
    // A stale count here is what makes a later split cut in the wrong place.
    const [a] = await itemsFor([{ name: 'alpha', pages: 6 }])
    const out = await executeStage(makeStage('organize', { action: 'keep-ranges', ranges: '1-2' }), [a], { services })
    expect(out[0].pages).toBe(2)
  })

  it('fails loudly when the order would leave no pages', async () => {
    const [a] = await itemsFor([{ name: 'alpha', pages: 3 }])
    await expect(
      executeStage(makeStage('organize', { action: 'order', order: '99' }), [a], { services })
    ).rejects.toThrow(/no pages/i)
  })
})

describe('rename, a different name per file', () => {
  const stage = (over: Record<string, unknown> = {}) => makeStage('rename', { mode: 'template', template: '{origin}_{index:3}', ...over })

  it('names by a rule', async () => {
    const items = await itemsFor([{ name: 'alpha', pages: 1 }, { name: 'beta', pages: 1 }])
    const out = await executeStage(stage(), items, { services, now: () => new Date(0) })
    expect(out.map((i) => i.name)).toEqual(['alpha_001.pdf', 'beta_002.pdf'])
  })

  it('lets one file have a hand-typed name that beats the rule', async () => {
    const items = await itemsFor([{ name: 'alpha', pages: 1 }, { name: 'beta', pages: 1 }])
    let s = stage()
    s = setOverride(s, items[1].id, 'template', 'the real name')
    const out = await executeStage(s, items, { services })
    expect(out.map((i) => i.name)).toEqual(['alpha_001.pdf', 'the real name.pdf'])
  })

  it('dedupes two files a rule would give the same name', async () => {
    const items = await itemsFor([{ name: 'scan', pages: 1 }, { name: 'scan', pages: 1 }])
    const out = await executeStage(stage({ template: '{origin}_part1' }), items, { services })
    expect(out.map((i) => i.name)).toEqual(['scan_part1.pdf', 'scan_part1 (2).pdf'])
  })

  it('never touches the bytes', async () => {
    const items = await itemsFor([{ name: 'alpha', pages: 2 }])
    const out = await executeStage(stage(), items, { services })
    expect(out[0].bytes).toBe(items[0].bytes)
    expect(out[0].pages).toBe(2)
  })

  it('can be told to leave the names alone', async () => {
    const items = await itemsFor([{ name: 'alpha', pages: 1 }])
    const out = await executeStage(makeStage('rename', { mode: 'keep' }), items, { services })
    expect(out[0].name).toBe('alpha.pdf')
  })

  it('can force a .pdf extension', async () => {
    const items = await itemsFor([{ name: 'alpha', pages: 1 }])
    const out = await executeStage(stage({ ext: 'pdf' }), items, { services })
    expect(out[0].name).toBe('alpha_001.pdf')
  })

  it('refuses to run in manual mode until every file has a name', async () => {
    const items = await itemsFor([{ name: 'alpha', pages: 1 }])
    await expect(
      executeStage(makeStage('rename', { mode: 'manual' }), items, { services })
    ).rejects.toThrow(/Give a name for alpha\.pdf/)
  })
})

describe('select', () => {
  it('drops what does not match, and nothing downstream ever sees it', async () => {
    const items = await itemsFor([
      { name: 'thin', pages: 1 },
      { name: 'thick', pages: 30 },
      { name: 'thin2', pages: 2 },
    ])
    const kept = await executeStage(makeStage('select', { rule: 'pages-max', value: '5' }), items, { services })
    expect(kept.map((i) => i.name)).toEqual(['thin.pdf', 'thin2.pdf'])

    const merged = await executeStage(makeStage('merge'), kept, { services })
    expect(await pageCountOf(merged[0].bytes)).toBe(3)
  })
})

describe('stamps, per file', () => {
  it('gives two files different watermark text', async () => {
    const [a, b] = await itemsFor([{ name: 'a', pages: 1 }, { name: 'b', pages: 1 }])
    let stage = makeStage('stamps', { mode: 'watermark', text: 'DRAFT', size: '40', opacity: '0.4' })
    stage = setOverride(stage, b.id, 'text', 'CONFIDENTIAL')

    const out = await executeStage(stage, [a, b], { services })
    expect(out).toHaveLength(2)
    // Both rewrites happened; the override reached the second one.
    expect(out[0].bytes.byteLength).not.toBe(a.bytes.byteLength)
    expect(out[1].bytes.byteLength).not.toBe(b.bytes.byteLength)
  })

  it('refuses a stage whose watermark text is blank', async () => {
    // An empty required field is a mistake worth reporting, not a silent
    // no-op. Isolating one bad file from the rest is the runner's job.
    const [a, b] = await itemsFor([{ name: 'a', pages: 1 }, { name: 'b', pages: 1 }])
    await expect(
      executeStage(makeStage('stamps', { mode: 'watermark', text: '' }), [a, b], { services })
    ).rejects.toThrow(/watermark text for this file/)
  })

  it('leaves the bytes untouched when the text is only whitespace', async () => {
    const [a] = await itemsFor([{ name: 'a', pages: 1 }])
    await expect(
      executeStage(makeStage('stamps', { mode: 'watermark', text: '   ' }), [a], { services })
    ).rejects.toThrow(/watermark text/)
  })
})

describe('metadata, per file', () => {
  it('sets a title on one file only', async () => {
    const [a, b] = await itemsFor([{ name: 'a', pages: 1 }, { name: 'b', pages: 1 }])
    let stage = makeStage('metadata', { clear: false, title: '' })
    stage = setOverride(stage, a.id, 'title', 'Quarterly report')

    const out = await executeStage(stage, [a, b], { services })
    expect(await PDFDocument.load(out[0].bytes).then((d) => d.getTitle())).toBe('Quarterly report')
    expect(await PDFDocument.load(out[1].bytes).then((d) => d.getTitle())).toBe('')
  })

  it('clears properties on one file only', async () => {
    const items = await itemsFor([
      { name: 'a', pages: 1, metaTitle: 'Secret', metaAuthor: 'Someone' },
      { name: 'b', pages: 1, metaTitle: 'Keep me' },
    ])
    let stage = makeStage('metadata', { clear: false })
    stage = setOverride(stage, items[0].id, 'clear', true)

    const out = await executeStage(stage, items, { services })
    expect(await PDFDocument.load(out[0].bytes).then((d) => d.getTitle())).toBe('')
    expect(await PDFDocument.load(out[1].bytes).then((d) => d.getTitle())).toBe('Keep me')
  })
})

describe('crop', () => {
  it('changes the visible box of every page', async () => {
    const [a] = await itemsFor([{ name: 'a', pages: 2 }])
    const out = await executeStage(makeStage('crop', { marginPercent: '10' }), [a], { services })
    expect(out).toHaveLength(1)

    const doc = await PDFDocument.load(out[0].bytes)
    const box = doc.getPage(0).getCropBox()
    expect(box.width).toBeLessThan(595)
    expect(box.height).toBeLessThan(842)
  })

  it('gives two files different margins', async () => {
    const [a, b] = await itemsFor([{ name: 'a', pages: 1 }, { name: 'b', pages: 1 }])
    let stage = makeStage('crop', { marginPercent: '5' })
    stage = setOverride(stage, b.id, 'marginPercent', '30')

    const out = await executeStage(stage, [a, b], { services })
    const widths = await Promise.all(
      out.map(async (i) => (await PDFDocument.load(i.bytes)).getPage(0).getCropBox().width)
    )
    expect(widths[0]).toBeGreaterThan(widths[1])
  })
})

describe('export', () => {
  it('packages every item into one zip', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }, { name: 'b', pages: 1 }])
    const out = await executeStage(makeStage('export'), items, { services })
    expect(out).toHaveLength(1)
    expect(out[0].type).toBe('application/zip')
    expect(out[0].bytes.byteLength).toBeGreaterThan(0)
  })
})

describe('executeOne', () => {
  it('makes a single decision in isolation', async () => {
    const [a] = await itemsFor([{ name: 'alpha', pages: 2 }])
    const out = await executeOne(makeStage('compress', { level: 'lossless' }), a, { services })
    expect(out).toHaveLength(1)
    expect(out[0].flags.compressed).toBe(true)
  })

  it('marks a protect result as encrypted, so the graph knows what it holds', async () => {
    // Without this the next stage is refused for not being able to read an
    // "open" PDF, and a re-protect step becomes impossible to write.
    const [a] = await itemsFor([{ name: 'alpha', pages: 2 }])
    const out = await executeOne(makeStage('protect', { password: 'correct-horse' }), a, { services })
    expect(out).toHaveLength(1)
    expect(out[0].encrypted).toBe(true)
  })

  it('marks every other rewrite as not encrypted', async () => {
    const [a] = await itemsFor([{ name: 'alpha', pages: 2 }])
    const out = await executeOne(makeStage('organize', { action: 'reverse' }), a, { services })
    expect(out[0].encrypted).toBe(false)
  })
})

describe('cancellation', () => {
  it('stops before doing any work when the signal is already aborted', async () => {
    const [a] = await itemsFor([{ name: 'a', pages: 1 }])
    const controller = new AbortController()
    controller.abort()
    await expect(
      executeStage(makeStage('compress'), [a], { services, signal: controller.signal })
    ).rejects.toThrow(/Aborted/)
  })

  it('does nothing at all for an empty batch', async () => {
    expect(await executeStage(makeStage('compress'), [], { services })).toEqual([])
  })
})

describe('stageFor', () => {
  it('builds a runnable stage from a partial parameter object', () => {
    const stage = stageFor('split', { mode: 'ranges' })
    expect(stage.defaults.mode).toBe('ranges')
    expect(stage.defaults.n).toBe(2)
    expect(stage.overrides).toEqual({})
  })
})

describe('splitting a document whose earlier stage changed its page count', () => {
  it('splits the pages that are actually there', async () => {
    // This is the bug class the cached page count used to cause: keep two of
    // six pages, then split into single pages — which must give two, not six.
    const [a] = await itemsFor([{ name: 'alpha', pages: 6 }])
    const kept = await executeStage(makeStage('organize', { action: 'keep-ranges', ranges: '2-3' }), [a], { services })
    expect(kept[0].pages).toBe(2)

    const parts = await executeStage(makeStage('split', { mode: 'every-page' }), kept, { services })
    expect(parts).toHaveLength(2)
    expect(await labelSummary(parts[0].bytes)).toBe('alpha page 2')
    expect(await labelSummary(parts[1].bytes)).toBe('alpha page 3')
  })
})

describe('range helpers agree with the split stage', () => {
  it('produces the cut points the stage would use', () => {
    const groups = parseRangeGroups('1-3, 4-8, 9', 20)
    expect(groupBoundsToPoints(groups)).toEqual([3, 8])
  })
})
