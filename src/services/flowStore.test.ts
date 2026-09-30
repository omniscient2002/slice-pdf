import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  asTemplate, isRunnable, loadFlows, makeFlow, newFlowId, removeFlow, saveFlows, upsertFlow,
  type UserFlow,
} from './flowStore'
import { makeStage, setOverride } from './flowGraph'

/** A localStorage stand-in, since Node does not provide one by default. */
class MemoryStorage {
  map = new Map<string, string>()
  get length() { return this.map.size }
  key(i: number) { return [...this.map.keys()][i] ?? null }
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null }
  setItem(k: string, v: string) { this.map.set(k, String(v)) }
  removeItem(k: string) { this.map.delete(k) }
  clear() { this.map.clear() }
}

let store: MemoryStorage

beforeEach(() => {
  store = new MemoryStorage()
  vi.stubGlobal('localStorage', store)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const KEY = 'slicepdf.flows.v3'
const read = () => JSON.parse(store.getItem(KEY)!)

describe('saving and reopening a template', () => {
  it('round-trips a flow', () => {
    const flow = makeFlow([makeStage('split', { mode: 'ranges' }), makeStage('compress')])
    upsertFlow([], flow)
    const [loaded] = loadFlows()
    expect(loaded.name).toBe(flow.name)
    expect(loaded.stages.map((s) => s.op)).toEqual(['split', 'compress'])
    expect(loaded.stages[0].defaults.mode).toBe('ranges')
  })

  it('never persists per-file overrides', () => {
    // Overrides are keyed by item ids that die with the run. Saving them would
    // resurrect answers about files the user closed days ago, every one wrong.
    let stage = makeStage('compress')
    stage = setOverride(stage, 'a-file-from-tuesday', 'level', 'extreme')
    upsertFlow([], makeFlow([stage]))

    expect(read()[0].stages[0].overrides).toEqual({})
    expect(loadFlows()[0].stages[0].overrides).toEqual({})
  })

  it('saves the batch defaults alongside the rules', () => {
    let stage = makeStage('compress')
    stage = setOverride(stage, 'x', 'level', 'strong')
    upsertFlow([], makeFlow([stage]))
    expect(read()[0].stages[0].defaults.level).toBe('recommended')
  })

  it('re-applies defaults for a field added since the template was saved', () => {
    store.setItem(KEY, JSON.stringify([
      { id: 'f1', name: 'old', createdAt: 1, updatedAt: 1, stages: [{ op: 'split', defaults: { mode: 'ranges' } }] },
    ]))
    const [flow] = loadFlows()
    // `n` did not exist when this was written; it must still have a value.
    expect(flow.stages[0].defaults.n).toBe(2)
    expect(flow.stages[0].defaults.mode).toBe('ranges')
  })

  it('drops a key the operation no longer declares', () => {
    store.setItem(KEY, JSON.stringify([
      { id: 'f1', name: 'x', stages: [{ op: 'split', defaults: { mode: 'every-page', removedField: 'x' } }] },
    ]))
    expect(loadFlows()[0].stages[0].defaults.removedField).toBeUndefined()
  })

  it('discards one malformed record without losing the good ones', () => {
    const good = makeFlow([makeStage('compress')])
    store.setItem(KEY, JSON.stringify([
      { id: 'bad1', name: 'no stages', stages: [] },
      { id: 'bad2', name: 'unknown op', stages: [{ op: 'teleport', defaults: {} }] },
      { id: 'bad3', stages: [{ op: 'split', defaults: {} }] },
      good,
    ]))
    const loaded = loadFlows()
    expect(loaded).toHaveLength(1)
    expect(loaded[0].id).toBe(good.id)
  })

  it('discards a record whose chain no longer type-checks', () => {
    // A template that cannot run is worse than no template: the user picks it
    // and discovers the problem only when it fails.
    store.setItem(KEY, JSON.stringify([
      { id: 'f', name: 'impossible', stages: [
        { op: 'convert', defaults: { target: 'pdf_to_text' } },
        { op: 'compress', defaults: {} },
      ] },
    ]))
    expect(loadFlows()).toEqual([])
  })

  it('survives corrupt JSON', () => {
    store.setItem(KEY, '{not json')
    expect(loadFlows()).toEqual([])
  })

  it('survives JSON that is not an array', () => {
    store.setItem(KEY, '{"flows":[]}')
    expect(loadFlows()).toEqual([])
  })

  it('returns nothing when storage is empty', () => {
    expect(loadFlows()).toEqual([])
  })

  it('fills in missing timestamps rather than showing NaN', () => {
    store.setItem(KEY, JSON.stringify([{ id: 'f', name: 'x', stages: [{ op: 'split', defaults: {} }] }]))
    const [flow] = loadFlows()
    expect(Number.isFinite(flow.createdAt)).toBe(true)
    expect(Number.isFinite(flow.updatedAt)).toBe(true)
  })
})

describe('when storage is unavailable', () => {
  it('reads nothing rather than throwing', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(loadFlows()).toEqual([])
  })

  it('saves nothing rather than throwing', () => {
    vi.stubGlobal('localStorage', undefined)
    const flow = makeFlow([makeStage('compress')])
    expect(() => saveFlows([flow])).not.toThrow()
  })

  it('survives storage that throws on write', () => {
    // A full quota must not break the builder mid-run.
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceededError') },
    })
    expect(() => upsertFlow([], makeFlow([makeStage('compress')]))).not.toThrow()
  })
})

describe('editing the list', () => {
  it('puts a new flow first', () => {
    const a = makeFlow([makeStage('compress')], 'A')
    const b = makeFlow([makeStage('split')], 'B')
    expect(upsertFlow([a], b).map((f) => f.name)).toEqual(['B', 'A'])
  })

  it('replaces a flow with the same id in place', () => {
    const a = makeFlow([makeStage('compress')], 'A')
    const next = upsertFlow([a], { ...a, name: 'Renamed' })
    expect(next).toHaveLength(1)
    expect(next[0].name).toBe('Renamed')
  })

  it('stamps updatedAt when a flow is edited', () => {
    const a = makeFlow([makeStage('compress')], 'A')
    const next = upsertFlow([a], { ...a, name: 'Renamed' })
    expect(next[0].updatedAt).toBeGreaterThanOrEqual(a.updatedAt)
  })

  it('removes a flow by id', () => {
    const a = makeFlow([makeStage('compress')], 'A')
    const b = makeFlow([makeStage('split')], 'B')
    expect(removeFlow([a, b], a.id).map((f) => f.name)).toEqual(['B'])
  })

  it('caps the list so storage cannot grow without bound', () => {
    const many: UserFlow[] = Array.from({ length: 140 }, (_, i) =>
      makeFlow([makeStage('compress')], `Flow ${i}`)
    )
    saveFlows(many)
    expect(loadFlows().length).toBeLessThanOrEqual(100)
  })
})

describe('isRunnable', () => {
  it('accepts a sound chain', () => {
    expect(isRunnable(makeFlow([makeStage('split'), makeStage('compress')]))).toBe(true)
  })

  it('rejects an empty flow', () => {
    expect(isRunnable(makeFlow([]))).toBe(false)
  })

  it('rejects a chain whose last step reads something unreadable', () => {
    expect(isRunnable(makeFlow([
      makeStage('convert', { target: 'pdf_to_text' }),
      makeStage('compress'),
    ]))).toBe(false)
  })
})

describe('asTemplate', () => {
  it('copies the rules and drops the answers', () => {
    let stage = makeStage('compress')
    stage = setOverride(stage, 'old-file', 'level', 'extreme')
    const copy = asTemplate(makeFlow([stage], 'My flow'))

    expect(copy.name).toBe('My flow copy')
    expect(copy.id).not.toBe('')
    expect(copy.stages[0].defaults).toEqual(stage.defaults)
    expect(copy.stages[0].overrides).toEqual({})
  })

  it('does not share the defaults object with the original', () => {
    const original = makeFlow([makeStage('compress')], 'x')
    const copy = asTemplate(original)
    copy.stages[0].defaults.level = 'mutated'
    expect(original.stages[0].defaults.level).toBe('recommended')
  })
})

describe('newFlowId', () => {
  it('never repeats', () => {
    const ids = new Set(Array.from({ length: 500 }, () => newFlowId()))
    expect(ids.size).toBe(500)
  })

  it('is not the same as the flow it was made for', () => {
    const flow = makeFlow([makeStage('compress')])
    expect(newFlowId()).not.toBe(flow.id)
  })
})
