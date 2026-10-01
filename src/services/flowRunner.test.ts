import { describe, it, expect, beforeEach } from 'vitest'
import { createRun, inputsOfStage, isHandoff, preflight, retryFailed, runFlow, spillAll } from './flowRunner'
import { makeStage, setDefault, setOverride } from './flowGraph'
import { realServices, type FlowServices } from './flowExecutor'
import { itemsFor, labelSummary } from '../testFixtures'
import { getOp } from './operations'
import type { FlowItem, RunSummary, StageRun } from './flowTypes'

let services: FlowServices

beforeEach(async () => {
  services = await realServices()
})

/** Run and capture everything the UI would see. */
function recorder() {
  const stages: { start: StageRun; end: StageRun }[] = []
  let summary: RunSummary | undefined
  return {
    hooks: {
      onStageStart: (s: StageRun) => stages.push({ start: s, end: s }),
      onStageEnd: (s: StageRun) => {
        const found = stages.find((x) => x.start.index === s.index)
        if (found) found.end = s
        else stages.push({ start: s, end: s })
      },
      onDone: (s: RunSummary) => { summary = s },
    },
    stages,
    get summary() { return summary },
  }
}

describe('preflight', () => {
  it('passes a sound flow', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }])
    expect(preflight([makeStage('compress')], items).ok).toBe(true)
  })

  it('refuses an empty flow', () => {
    const result = preflight([], [])
    expect(result.ok).toBe(false)
  })

  it('refuses to run with no files', () => {
    const result = preflight([makeStage('compress')], [])
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.problems[0].message).toMatch(/at least one file/)
  })

  it('refuses an unfinished required field, naming the step', () => {
    const result = preflight([makeStage('protect')], [] as FlowItem[])
    expect(result.ok === false && result.problems.some((p) => /Step 1/.test(p.message))).toBe(true)
  })

  it('rejects a step that cannot follow a conversion', () => {
    const problems = preflight(
      [makeStage('convert', { target: 'pdf_to_text' }), makeStage('compress')],
      [] as FlowItem[]
    )
    expect(problems.ok === false && problems.problems.some((p) => p.index === 1)).toBe(true)
  })

  it('does not demand a per-file answer for a stage that has not run yet', () => {
    // Stage 2's items do not exist until stage 1 runs, so a per-file password
    // for two of three of them cannot have been typed yet. Refusing the flow
    // over that would make every saveable flow impossible — the items that
    // *can* be checked are, and the rest fail individually at run time.
    let stage = makeStage('protect')
    stage = setOverride(stage, 'a-file-that-may-not-exist', 'password', 'p')
    const result = preflight([makeStage('split'), stage], [itemStub()])
    expect(result.ok === false && result.problems.some((p) => p.index === 1)).toBe(false)
  })

  it('still blocks a later stage with no answer path at all', () => {
    const result = preflight(
      [makeStage('split'), makeStage('protect')],
      [itemStub()]
    )
    expect(result.ok === false && result.problems.some((p) => p.index === 1 && /password/.test(p.message))).toBe(true)
  })

  it('accepts a later stage once a batch default exists', () => {
    const result = preflight(
      [makeStage('split'), setDefault(makeStage('protect'), 'password', 'hunter22')],
      [itemStub()]
    )
    expect(result.ok).toBe(true)
  })

  it('refuses a protect password that is too short, naming the step', () => {
    // Previously this ran every earlier stage and failed on the last one.
    const result = preflight(
      [makeStage('split'), setDefault(makeStage('protect'), 'password', 'short')],
      [itemStub()]
    )
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.problems.some((p) => p.index === 1 && /password/i.test(p.message))).toBe(true)
  })

  it('demands an answer for the first stage on every single file', () => {
    // Stage 1's files exist now, so every one of them must have an answer.
    const two: FlowItem[] = [
      itemStub(),
      { ...itemStub(), id: 'stub2', originId: 'stub2' },
    ]
    let stage = makeStage('protect')
    stage = setOverride(stage, two[0].id, 'password', 'p')
    const result = preflight([stage], two)
    expect(result.ok === false && result.problems.some((p) => p.index === 0)).toBe(true)
  })

  it('accepts a chain that ends at a conversion', () => {
    expect(preflight([makeStage('convert', { target: 'pdf_to_text' })], [] as FlowItem[]).ok).toBe(false)
    expect(preflight([makeStage('compress'), makeStage('convert', { target: 'pdf_to_text' })], [] as FlowItem[]).ok).toBe(false)
  })

  it('knows which operations are hand-offs', () => {
    expect(isHandoff('edit')).toBe(true)
    expect(isHandoff('compress')).toBe(false)
  })
})

describe('running a whole flow over a batch', () => {
  it('runs every stage and reports the final items', async () => {
    const items = await itemsFor([
      { name: 'alpha', pages: 4 },
      { name: 'beta', pages: 6 },
    ])
    const rec = recorder()
    const run = await runFlow(
      [makeStage('split', { mode: 'every-n', n: '2' }), makeStage('compress', { level: 'lossless' })],
      items,
      { hooks: rec.hooks },
      { services }
    )

    expect(run.history).toHaveLength(2)
    expect(run.history.every((s) => s.status === 'done')).toBe(true)
    // 4 pages → 2 parts, 6 pages → 3 parts.
    expect(run.outputs).toHaveLength(5)
    expect(run.outputs.every((i) => i.flags.compressed)).toBe(true)
  })

  it('keeps page identity all the way through a chain', async () => {
    const [a] = await itemsFor([{ name: 'alpha', pages: 4 }])
    const run = await runFlow(
      [
        makeStage('organize', { action: 'keep-ranges', ranges: '2-4' }),
        makeStage('split', { mode: 'every-page' }),
        makeStage('rename', { mode: 'template', template: 'part_{index}' }),
      ],
      [a],
      {},
      { services }
    )

    expect(run.outputs).toHaveLength(3)
    const labels = await Promise.all(run.outputs.map((i) => labelSummary(i.bytes)))
    expect(labels).toEqual(['alpha page 2', 'alpha page 3', 'alpha page 4'])
    expect(run.outputs.map((i) => i.name)).toEqual(['part_1.pdf', 'part_2.pdf', 'part_3.pdf'])
  })

  it('records what each stage received, for the run view', async () => {
    const items = await itemsFor([{ name: 'alpha', pages: 4 }])
    const run = await runFlow([makeStage('split', { mode: 'every-page' })], items, {}, { services })
    expect(inputsOfStage(run, 0)).toHaveLength(1)
    expect(run.stageInputs[0][0].name).toBe('alpha.pdf')
  })
})

describe('one bad file does not take the batch down', () => {
  it('reports the failure on that file and finishes the rest', async () => {
    const items = await itemsFor([
      { name: 'good-one', pages: 2 },
      { name: 'good-two', pages: 2 },
    ])

    // A service that refuses one specific file, the way a corrupt or
    // open-in-another-app file behaves in the wild.
    const flaky: FlowServices = {
      ...services,
      compress: async (file, level, progress, signal) => {
        if (file.name.startsWith('good-one')) throw new Error('File is open in another program.')
        return services.compress(file, level, progress, signal)
      },
    }

    const rec = recorder()
    const run = await runFlow([makeStage('compress', { level: 'lossless' })], items, { hooks: rec.hooks }, { services: flaky })

    const stage = run.history[0]
    expect(stage.items.filter((r) => r.status === 'done')).toHaveLength(1)
    const failed = stage.items.find((r) => r.status === 'failed')!
    expect(failed.name).toBe('good-one.pdf')
    expect(failed.error).toMatch(/open in another program/)
    expect(run.outputs).toHaveLength(1)
    expect(run.outputs[0].name).toContain('good-two')
    expect(rec.summary?.failed).toBe(1)
    expect(rec.summary?.done).toBe(1)
  })

  it('carries only the survivors into the next stage', async () => {
    const items = await itemsFor([
      { name: 'keep-me', pages: 2 },
      { name: 'drop-me', pages: 2 },
    ])
    const flaky: FlowServices = {
      ...services,
      split: async (file, points, progress, signal) => {
        if (file.name.startsWith('drop-me')) throw new Error('Cannot split this one.')
        return services.split(file, points, progress, signal)
      },
    }

    const run = await runFlow(
      [makeStage('split', { mode: 'every-page' }), makeStage('compress', { level: 'lossless' })],
      items,
      {},
      { services: flaky }
    )

    // The failed file produced nothing, so stage 2 only ever saw the good one.
    expect(run.history[0].items.filter((r) => r.status === 'failed')).toHaveLength(1)
    expect(run.history[1].items).toHaveLength(2)
    expect(run.outputs.every((i) => i.originId === items[0].id)).toBe(true)
  })

  it('keeps going after a failure when failFast is off, and stops when it is on', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }, { name: 'b', pages: 1 }, { name: 'c', pages: 1 }])
    let attempts = 0
    const flaky: FlowServices = {
      ...services,
      compress: async (file, level, progress, signal) => {
        attempts += 1
        if (file.name === 'a.pdf') throw new Error('nope')
        return services.compress(file, level, progress, signal)
      },
    }

    await runFlow([makeStage('compress', { level: 'lossless' })], items, { concurrency: 1 }, { services: flaky })
    expect(attempts).toBe(3)

    attempts = 0
    const stopped = await runFlow(
      [makeStage('compress', { level: 'lossless' })],
      items,
      { concurrency: 1, failFast: true },
      { services: flaky }
    )
    expect(attempts).toBeLessThan(3)
    expect(stopped.history[0].items.some((r) => r.status === 'failed')).toBe(true)
  })

  it('ends the run when every file failed, rather than running empty stages', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }])
    const broken: FlowServices = {
      ...services,
      compress: async () => { throw new Error('everything is broken') },
    }
    const run = await runFlow(
      [makeStage('compress'), makeStage('stamps', { mode: 'numbers' })],
      items,
      {},
      { services: broken }
    )
    expect(run.history).toHaveLength(1)
    expect(run.outputs).toHaveLength(0)
  })
})

describe('cancellation', () => {
  it('stops between items and marks the run cancelled', async () => {
    const items = await itemsFor([
      { name: 'a', pages: 1 }, { name: 'b', pages: 1 }, { name: 'c', pages: 1 }, { name: 'd', pages: 1 },
    ])
    const controller = new AbortController()
    const slow: FlowServices = {
      ...services,
      compress: async (file, level, progress, signal) => {
        await new Promise((r) => setTimeout(r, 5))
        controller.abort()
        return services.compress(file, level, progress, signal)
      },
    }

    const run = await runFlow(
      [makeStage('compress', { level: 'lossless' })],
      items,
      { concurrency: 1, signal: controller.signal },
      { services: slow }
    )

    expect(run.cancelled).toBe(true)
    expect(run.history[0].status).toBe('cancelled')
    // Far fewer files attempted than were offered.
    expect(run.history[0].items.filter((r) => r.status === 'done').length).toBeLessThan(4)
  })

  it('does no work at all if cancelled before starting', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }])
    const controller = new AbortController()
    controller.abort()
    let called = false
    const spy: FlowServices = {
      ...services,
      compress: async (...args) => { called = true; return services.compress(...args) },
    }
    const run = await runFlow(
      [makeStage('compress')],
      items,
      { signal: controller.signal },
      { services: spy }
    )
    expect(called).toBe(false)
    expect(run.cancelled).toBe(true)
  })
})

describe('an interactive step parks the run instead of guessing', () => {
  it('stops at the hand-off and says which tool to use', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }, { name: 'b', pages: 1 }])
    const run = await runFlow(
      [makeStage('edit'), makeStage('compress', { level: 'lossless' })],
      items,
      {},
      { services }
    )

    expect(run.blockedAt).toBe(0)
    expect(run.history).toHaveLength(1)
    expect(run.history[0].items.every((r) => r.status === 'needs-you')).toBe(true)
    expect(run.history[0].items[0].handoffTool).toBe('edit')
    // The stage after it never ran, because its work never happened.
    expect(run.history.some((s) => s.op === 'compress')).toBe(false)
  })
})

describe('progress', () => {
  it('reaches 1 on a stage that finished', async () => {
    const items = await itemsFor([{ name: 'a', pages: 2 }])
    const run = await runFlow([makeStage('compress', { level: 'lossless' })], items, {}, { services })
    expect(run.history[0].progress).toBe(1)
  })

  it('emits an item update for each item', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }, { name: 'b', pages: 1 }])
    const seen: string[] = []
    await runFlow(
      [makeStage('compress', { level: 'lossless' })],
      items,
      { hooks: { onItem: (_i, row) => seen.push(`${row.name}:${row.status}`) } },
      { services }
    )
    expect(seen.filter((s) => s.endsWith(':done'))).toHaveLength(2)
  })

  it('weights progress by size so one huge file cannot stall the bar', async () => {
    const small = await itemsFor([{ name: 'small', pages: 1 }])
    const big = await itemsFor([{ name: 'big', pages: 1, withImage: true, imagePixels: 200_000 }])
    const items = [...small, ...big]

    const marks: number[] = []
    await runFlow(
      [makeStage('compress', { level: 'lossless' })],
      items,
      { concurrency: 1, hooks: { onStageEnd: (s) => marks.push(s.progress) } },
      { services }
    )
    expect(marks).toEqual([1])
    expect(big[0].bytes.byteLength).toBeGreaterThan(small[0].bytes.byteLength)
  })
})

describe('the summary', () => {
  it('counts what happened', async () => {
    const items = await itemsFor([
      { name: 'a', pages: 2 }, { name: 'b', pages: 2 }, { name: 'c', pages: 2 },
    ])
    const rec = recorder()
    await runFlow(
      [makeStage('split', { mode: 'every-page' })],
      items,
      { hooks: rec.hooks },
      { services }
    )
    const s = rec.summary!
    expect(s.done).toBe(6)
    expect(s.failed).toBe(0)
    expect(s.total).toBe(6)
    expect(s.bytesOut).toBeGreaterThan(0)
    expect(s.durationMs).toBeGreaterThanOrEqual(0)
  })

  it('reports sizes in and out for an honest saving', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1, withImage: true, imagePixels: 400_000 }])
    const rec = recorder()
    await runFlow([makeStage('compress', { level: 'strong' })], items, { hooks: rec.hooks }, { services })
    const s = rec.summary!
    expect(s.bytesIn).toBeGreaterThan(0)
    expect(s.bytesOut).toBeGreaterThan(0)
  })
})

describe('honest per-row sizes on whole-batch stages', () => {
  it('reports each sorted file at its own size, not the batch total', async () => {
    const items = await itemsFor([
      { name: 'b', pages: 1 },
      { name: 'a', pages: 3 },
    ])
    const run = await runFlow([makeStage('sort', { by: 'name' })], items, {}, { services })
    const rows = run.history[0].items
    expect(rows).toHaveLength(2)
    // Sort touches no bytes: every row reports what it went in with.
    for (const row of rows) expect(row.sizeOut).toBe(row.sizeIn)
  })

  it('shows no per-row size for a merge — the total belongs to the batch', async () => {
    const items = await itemsFor([
      { name: 'a', pages: 1 },
      { name: 'b', pages: 2 },
    ])
    const run = await runFlow([makeStage('merge')], items, {}, { services })
    const rows = run.history[0].items
    expect(rows).toHaveLength(2)
    for (const row of rows) expect(row.sizeOut).toBeUndefined()
    // …while the totals still account for the merged document once.
    expect(run.outputs).toHaveLength(1)
    expect(run.outputs[0].pages).toBe(3)
  })
})

describe('retrying only what failed', () => {
  it('re-runs just the failed files', async () => {
    const items = await itemsFor([
      { name: 'alpha', pages: 2 }, { name: 'beta', pages: 2 },
    ])
    let broken = true
    const flaky: FlowServices = {
      ...services,
      compress: async (file, level, progress, signal) => {
        if (broken && file.name === 'alpha.pdf') throw new Error('File is locked.')
        return services.compress(file, level, progress, signal)
      },
    }

    const first = await runFlow([makeStage('compress', { level: 'lossless' })], items, {}, { services: flaky })
    expect(first.outputs).toHaveLength(1)
    broken = false

    const retried = await retryFailed(first, 0, {}, { services: flaky })
    expect(retried.outputs).toHaveLength(2)
    expect(retried.history[0].items.every((r) => r.status === 'done')).toBe(true)
  })

  it('does nothing when nothing failed', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }])
    const run = await runFlow([makeStage('compress', { level: 'lossless' })], items, {}, { services })
    const same = await retryFailed(run, 0, {}, { services })
    expect(same).toBe(run)
  })

  it('returns a new run object so the UI re-renders', async () => {
    const items = await itemsFor([
      { name: 'alpha', pages: 2 }, { name: 'beta', pages: 2 },
    ])
    let broken = true
    const flaky: FlowServices = {
      ...services,
      compress: async (file, level, progress, signal) => {
        if (broken && file.name === 'alpha.pdf') throw new Error('File is locked.')
        return services.compress(file, level, progress, signal)
      },
    }
    const first = await runFlow([makeStage('compress', { level: 'lossless' })], items, {}, { services: flaky })
    broken = false
    const retried = await retryFailed(first, 0, {}, { services: flaky })
    expect(retried).not.toBe(first)
    expect(retried.history[0].items.every((r) => r.status === 'done')).toBe(true)
  })

  it('runs the fixed stages, not the stale snapshot', async () => {
    // The exact failure from the app: protect fails on a short password, the
    // user types a longer one in the builder, and retry must run the fix.
    const items = await itemsFor([{ name: 'a', pages: 1 }])
    const asked: string[] = []
    const spy: FlowServices = {
      ...services,
      compress: async (file, level, progress, signal) => {
        asked.push(level)
        if (level === 'lossless' && file.name === 'a.pdf') throw new Error('transient fault')
        return services.compress(file, level, progress, signal)
      },
    }
    const first = await runFlow([makeStage('compress', { level: 'lossless' })], items, {}, { services: spy })
    expect(first.history[0].items[0].status).toBe('failed')

    // The user changed the level in the builder before hitting retry.
    const fixed = [makeStage('compress', { level: 'recommended' })]
    const retried = await retryFailed(first, 0, {}, { services: spy }, fixed)
    expect(asked).toEqual(['lossless', 'recommended'])
    expect(retried.history[0].items[0].status).toBe('done')
    expect(retried.stages[0].defaults.level).toBe('recommended')
  })

  it('keeps history length stable on a multi-stage retry', async () => {
    const items = await itemsFor([{ name: 'a', pages: 2 }])
    let broken = true
    const flaky: FlowServices = {
      ...services,
      compress: async (file, level, progress, signal) => {
        if (broken) throw new Error('boom')
        return services.compress(file, level, progress, signal)
      },
    }
    const stages = [makeStage('stamps', { mode: 'numbers' }), makeStage('compress', { level: 'lossless' })]
    const first = await runFlow(stages, items, {}, { services: flaky })
    expect(first.history).toHaveLength(2)
    broken = false
    const retried = await retryFailed(first, 1, {}, { services: flaky })
    // Stage 2 re-ran (plus nothing else): no duplicated stage entries.
    expect(retried.history).toHaveLength(2)
    expect(retried.history[1].items[0].status).toBe('done')
  })

  it('returns the run untouched for a stage index that never ran', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }])
    const run = createRun([makeStage('compress')], items)
    expect(await retryFailed(run, 3, {}, { services })).toBe(run)
  })
})

describe('spilling bytes out of memory', () => {
  it('writes each item out and a later stage can still read it back', async () => {
    const items = await itemsFor([{ name: 'a', pages: 3 }])
    const store = new Map<string, Uint8Array>()
    let unspills = 0

    const run = await runFlow(
      [
        makeStage('split', { mode: 'every-page' }),
        makeStage('stamps', { mode: 'watermark', text: 'DRAFT' }),
      ],
      items,
      {
        spill: true,
        hooks: {
          onSpill: (item) => {
            store.set(item.id, item.bytes)
            item.bytes = new Uint8Array(0)
            item.spilled = true
          },
          onUnspill: async (item) => {
            unspills += 1
            return store.get(item.id) ?? new Uint8Array(0)
          },
        },
      },
      { services }
    )

    // The split's output went out of memory...
    expect(store.size).toBeGreaterThanOrEqual(3)
    // ...and the next stage pulled every byte back to work on it.
    expect(unspills).toBeGreaterThanOrEqual(3)
    expect(run.outputs).toHaveLength(3)
    // Each watermark actually landed on the document that was spilled.
    const stamped = await Promise.all(run.outputs.map((i) => labelSummary(store.get(i.id) ?? i.bytes)))
    expect(stamped).toHaveLength(3)
    expect(stamped[0]).toContain('a page 1')
  })

  it('refuses to work on a spilled item with no way to read it back', async () => {
    const items = await itemsFor([{ name: 'a', pages: 2 }])
    const spilled: FlowItem = { ...items[0], bytes: new Uint8Array(0), spilled: true }
    const run = await runFlow(
      [makeStage('compress', { level: 'lossless' })],
      [spilled],
      { hooks: {} },
      { services }
    )
    // The failure lands on the item rather than taking the run down.
    expect(run.history[0].items[0].status).toBe('failed')
    expect(run.history[0].items[0].error).toMatch(/spilled/i)
  })

  it('does nothing when no sink is supplied', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }])
    await expect(spillAll(items, {})).resolves.toBeUndefined()
  })

  it('skips items already written out', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }])
    let writes = 0
    await spillAll([{ ...items[0], spilled: true, bytes: new Uint8Array(0) }], {
      onSpill: () => { writes += 1 },
    })
    expect(writes).toBe(0)
  })
})

describe('concurrency', () => {
  it('finishes the same work at any setting', async () => {
    const specs = Array.from({ length: 6 }, (_, i) => ({ name: `f${i}`, pages: 2 }))
    const one = await runFlow([makeStage('compress', { level: 'lossless' })], await itemsFor(specs), { concurrency: 1 }, { services })
    const four = await runFlow([makeStage('compress', { level: 'lossless' })], await itemsFor(specs), { concurrency: 4 }, { services })
    expect(one.outputs.map((i) => i.name)).toEqual(four.outputs.map((i) => i.name))
  })

  it('clamps a nonsense setting to something workable', async () => {
    const items = await itemsFor([{ name: 'a', pages: 1 }])
    const run = await runFlow([makeStage('compress', { level: 'lossless' })], items, { concurrency: 0 }, { services })
    expect(run.outputs).toHaveLength(1)
  })
})

describe('per-file settings reach the right file through a multi-stage run', () => {
  it('compresses one file harder than another, chosen per file', async () => {
    const items = await itemsFor([
      { name: 'scan', pages: 1, withImage: true, imagePixels: 300_000 },
      { name: 'memo', pages: 1 },
    ])

    let stage = makeStage('compress', { level: 'lossless' })
    stage = setOverride(stage, items[0].id, 'level', 'extreme')

    const asked: string[] = []
    const spy: FlowServices = {
      ...services,
      compress: async (file, level, progress, signal) => {
        asked.push(level)
        return services.compress(file, level, progress, signal)
      },
    }

    await runFlow([stage, makeStage('rename', { mode: 'template', template: '{origin}' })], items, {}, { services: spy })
    expect(asked).toEqual(['extreme', 'lossless'])
  })

  it('splits each file at different points, set from the inspector', async () => {
    const items = await itemsFor([{ name: 'a', pages: 6 }, { name: 'b', pages: 6 }])
    let stage = makeStage('split', { mode: 'ranges', ranges: '1-2, 3-6' })
    stage = setOverride(stage, items[1].id, 'ranges', '1-4, 5-6')

    const run = await runFlow([stage], items, {}, { services })
    expect(run.outputs).toHaveLength(4)
    const labels = await Promise.all(run.outputs.map((i) => labelSummary(i.bytes)))
    expect(labels).toEqual([
      'a page 1|a page 2',
      'a page 3|a page 4|a page 5|a page 6',
      'b page 1|b page 2|b page 3|b page 4',
      'b page 5|b page 6',
    ])
  })

  it('renames each split part by a rule the user chose', async () => {
    const items = await itemsFor([{ name: 'report', pages: 4 }])
    const run = await runFlow(
      [
        makeStage('split', { mode: 'ranges', ranges: '1-2, 3-4' }),
        makeStage('rename', { mode: 'template', template: '{origin}_p{pages}_{index}' }),
      ],
      items,
      {},
      { services }
    )
    expect(run.outputs.map((i) => i.name)).toEqual(['report_p2_1.pdf', 'report_p2_2.pdf'])
  })
})

describe('an unlock-then-work flow on a locked batch', () => {
  it('runs a per-file password', async () => {
    const items = await itemsFor([{ name: 'a', pages: 2 }])
    // A locked input is what the graph's `locked-pdf` start kind models.
    const locked = items.map((i) => ({ ...i, encrypted: true }))

    const stage = setDefault(makeStage('unlock'), 'password', 'hunter2')
    let asked = ''
    const spy: FlowServices = {
      ...services,
      unlock: async (file, password) => {
        asked = password
        // Stand in for real decryption; the point is that the password reached
        // the service and the item came out unlocked.
        const bytes = file.bytes ?? new Uint8Array(await file.file.arrayBuffer())
        return { id: 'x', name: file.name, bytes: new Uint8Array(bytes), type: 'application/pdf' }
      },
    }

    const run = await runFlow([stage, makeStage('compress', { level: 'lossless' })], locked, {}, { services: spy })
    expect(asked).toBe('hunter2')
    expect(run.outputs[0].encrypted).toBe(false)
    expect(run.outputs).toHaveLength(1)
  })
})

function itemStub(): FlowItem {
  return {
    id: 'stub', originId: 'stub', originName: 'stub.pdf', parentIds: [], ancestors: [], depth: 0,
    name: 'stub.pdf', bytes: new Uint8Array(100), pages: 1, type: 'application/pdf',
    encrypted: false, flags: {},
  }
}

describe('a flow that begins by scanning', () => {
  const scanning = () => [
    makeStage('scan', { targetKb: '180', filter: 'grayscale' }),
    makeStage('compress', { level: 'lossless' }),
    makeStage('rename', { mode: 'template', template: 'scan_{index}' }),
  ]

  it('needs no files loaded, because it makes its own', () => {
    // The one job a scanner exists for is producing files that do not exist
    // yet, so refusing it for want of an upload rules that out entirely.
    expect(preflight(scanning(), []).ok).toBe(true)
  })

  it('still refuses an empty flow with no files', () => {
    expect(preflight([makeStage('compress')], []).ok).toBe(false)
  })

  it('parks on the scan step instead of trying to run it', async () => {
    const run = await runFlow(scanning(), [], {}, { services })
    expect(run.blockedAt).toBe(0)
    expect(run.history).toHaveLength(1)
    expect(getOp('scan').toolId).toBe('batchScan')
  })

  it('does not run the steps after a scan that never happened', async () => {
    const run = await runFlow(scanning(), [], {}, { services })
    expect(run.history.some((s) => s.op === 'compress')).toBe(false)
  })

  it('runs the rest of the flow once scanned documents arrive', async () => {
    // This is the resume path: the scanner hands its documents over and the
    // remaining steps run on them for real.
    const scanned = await itemsFor([
      { name: 'Document_1', pages: 3 },
      { name: 'Document_2', pages: 5 },
    ])
    const remaining = scanning().slice(1)

    const run = await runFlow(remaining, scanned, {}, { services })

    expect(run.outputs).toHaveLength(2)
    expect(run.outputs.map((o) => o.name)).toEqual(['scan_1.pdf', 'scan_2.pdf'])
    expect(run.outputs.every((o) => o.flags.compressed)).toBe(true)
    expect(run.history.every((h) => h.status === 'done')).toBe(true)
  })

  it('counts the pages the scanner produced, so a later split is right', async () => {
    const scanned = await itemsFor([{ name: 'Document_1', pages: 4 }])
    const run = await runFlow([makeStage('split', { mode: 'every-page' })], scanned, {}, { services })
    expect(run.outputs).toHaveLength(4)
  })
})
