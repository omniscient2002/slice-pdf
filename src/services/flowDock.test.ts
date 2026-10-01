import { describe, it, expect, beforeEach } from 'vitest'
import { dockInputsFor, dockScanDocs, dockStage, isBatchDock } from './flowDock'
import { makeStage } from './flowGraph'
import { realServices, type FlowServices } from './flowExecutor'
import { itemsFor, labelSummary } from '../testFixtures'

let services: FlowServices

beforeEach(async () => {
  services = await realServices()
})

describe('dockInputsFor', () => {
  it('uses uploads for stage 0 and docked outputs after', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }])
    expect(dockInputsFor(0, items, {})).toBe(items)
    expect(dockInputsFor(1, items, {})).toBeNull()
    const docked = { 0: items }
    expect(dockInputsFor(1, items, docked)).toBe(items)
  })
})

describe('dockStage', () => {
  it('docks one stage only: split then stop', async () => {
    const items = await itemsFor([{ name: 'a', pages: 4 }])
    const out = await dockStage(makeStage('split', { mode: 'every-n', n: '2' }), items, { services })
    expect(out).toHaveLength(2)
    expect(out.map((i) => i.pages)).toEqual([2, 2])
  })

  it('docks a whole batch at once for merge', async () => {
    const items = await itemsFor([
      { name: 'a', pages: 1 },
      { name: 'b', pages: 2 },
    ])
    const out = await dockStage(makeStage('merge'), items, { services })
    expect(out).toHaveLength(1)
    expect(out[0].pages).toBe(3)
  })

  it('chains docks: stage 1 outputs become stage 2 inputs', async () => {
    const items = await itemsFor([{ name: 'report', pages: 4 }])
    const split = await dockStage(makeStage('split', { mode: 'ranges', ranges: '1-2, 3-4' }), items, { services })
    expect(split).toHaveLength(2)
    const renamed = await dockStage(
      makeStage('rename', { mode: 'template', template: '{origin}_{index}' }),
      split,
      { services }
    )
    expect(renamed.map((i) => i.name)).toEqual(['report_1.pdf', 'report_2.pdf'])
    const labels = await Promise.all(renamed.map((i) => labelSummary(i.bytes)))
    expect(labels).toEqual(['report page 1|report page 2', 'report page 3|report page 4'])
  })
})

describe('isBatchDock', () => {
  it('docks merge/sort/rename/export as one batch', () => {
    for (const op of ['merge', 'sort', 'rename', 'export'] as const) {
      expect(isBatchDock(op)).toBe(true)
    }
    expect(isBatchDock('split')).toBe(false)
    expect(isBatchDock('compress')).toBe(false)
  })
})

describe('dockScanDocs', () => {
  it('docks every scanned document, not just the first', async () => {
    const items = await itemsFor([
      { name: 'Document_1', pages: 2 },
      { name: 'Document_2', pages: 3 },
      { name: 'Document_3', pages: 1 },
    ])
    const outputs = items.map((i) => ({ id: i.id, name: i.name, bytes: i.bytes, type: 'application/pdf' }))
    const docked = await dockScanDocs(outputs)
    expect(docked).toHaveLength(3)
    expect(docked.map((d) => d.pages)).toEqual([2, 3, 1])
  })

  it('dedupes scan names so nothing overwrites downstream', async () => {
    const items = await itemsFor([
      { name: 'scan', pages: 1 },
      { name: 'scan', pages: 1 },
    ])
    const outputs = items.map((i, n) => ({ id: `s${n}`, name: 'Document_1.pdf', bytes: i.bytes, type: 'application/pdf' }))
    const docked = await dockScanDocs(outputs)
    expect(new Set(docked.map((d) => d.name)).size).toBe(2)
  })
})
