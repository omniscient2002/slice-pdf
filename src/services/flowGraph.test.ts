import { describe, it, expect } from 'vitest'
import { getOp } from './operations'
import {
  allowedNext, clearOverride, currentArtifact, defaultParams, FLOW_OPS, groupBoundsToPoints,
  isBatchOp, isFanOutOp, makeStage, missingParams, needsWholeSet, nearestLegalSlot, nextOptions, outputOf,
  overrideCount, parsePageOrder, parseRangeGroups, parseRanges, perFileParams, pruneOverrides,
  needsNoInput, paramsFor, relocateStage, resolveParams, setDefault, setOverride,
  startArtifactFor, supportsPerFile, unanswerableParams, validateFlow,
} from './flowGraph'
import type { FlowItem, StageConfig } from './flowTypes'

const item = (id: string, extra: Partial<FlowItem> = {}): FlowItem => ({
  id, originId: id, originName: `${id}.pdf`, parentIds: [], ancestors: [], depth: 0,
  name: `${id}.pdf`, bytes: new Uint8Array(10), pages: 1, type: 'application/pdf',
  encrypted: false, flags: {}, ...extra,
})

describe('the two layers of stage settings', () => {
  it('an item with no override gets the batch default', () => {
    const stage: StageConfig = {
      op: 'compress',
      defaults: { level: 'recommended' },
      overrides: { a: { level: 'extreme' } },
    }
    expect(resolveParams(stage, 'a').level).toBe('extreme')
    expect(resolveParams(stage, 'b').level).toBe('recommended')
  })

  it('an override only replaces the keys it names', () => {
    const stage: StageConfig = {
      op: 'compress',
      defaults: { level: 'strong', targetKb: 500 },
      overrides: { a: { targetKb: 100 } },
    }
    expect(resolveParams(stage, 'a')).toEqual({ level: 'strong', targetKb: 100 })
  })

  it('resolving with no item id yields the defaults alone', () => {
    const stage: StageConfig = { op: 'compress', defaults: { level: 'strong' }, overrides: { a: { level: 'lossless' } } }
    expect(resolveParams(stage, null)).toEqual({ level: 'strong' })
  })

  it('does not hand out a reference to the stored params', () => {
    const stage: StageConfig = { op: 'compress', defaults: { level: 'strong' }, overrides: {} }
    const got = resolveParams(stage, 'a')
    got.level = 'mutated'
    expect(stage.defaults.level).toBe('strong')
  })
})

describe('overriding one file without touching the batch', () => {
  it('sets and replaces a single key for one item', () => {
    let stage = makeStage('compress')
    stage = setOverride(stage, 'a', 'level', 'extreme')
    stage = setOverride(stage, 'a', 'targetKb', '250')
    expect(stage.overrides.a).toEqual({ level: 'extreme', targetKb: '250' })
    expect(overrideCount(stage)).toBe(1)
  })

  it('clears one item back to the batch setting', () => {
    let stage = makeStage('compress')
    stage = setOverride(stage, 'a', 'level', 'extreme')
    stage = setOverride(stage, 'b', 'level', 'lossless')
    stage = clearOverride(stage, 'a')
    expect(stage.overrides.a).toBeUndefined()
    expect(stage.overrides.b).toEqual({ level: 'lossless' })
    expect(resolveParams(stage, 'a').level).toBe('recommended')
  })

  it('changing a batch default leaves every override intact', () => {
    let stage = makeStage('compress')
    stage = setOverride(stage, 'a', 'level', 'extreme')
    stage = setDefault(stage, 'level', 'strong')
    expect(stage.defaults.level).toBe('strong')
    expect(resolveParams(stage, 'a').level).toBe('extreme')
    expect(resolveParams(stage, 'b').level).toBe('strong')
  })

  it('drops overrides for items that have left the flow', () => {
    let stage = makeStage('compress')
    stage = setOverride(stage, 'a', 'level', 'extreme')
    stage = setOverride(stage, 'gone', 'level', 'lossless')
    stage = pruneOverrides(stage, ['a'])
    expect(Object.keys(stage.overrides)).toEqual(['a'])
  })
})

describe('readiness', () => {
  it('a stage with no required fields is ready immediately', () => {
    expect(stageIsReadyOk(makeStage('compress'))).toBe(true)
  })

  it('reports a required field that has no default and no override', () => {
    const stage = makeStage('protect')
    expect(missingParams(stage).map((s) => s.key)).toEqual(['password'])
  })

  it('accepts a batch default as an answer', () => {
    const stage = setDefault(makeStage('protect'), 'password', 'hunter22')
    expect(missingParams(stage)).toEqual([])
  })

  it('accepts a per-file override as an answer for that file', () => {
    let stage = setDefault(makeStage('protect'), 'password', 'shared88')
    stage = setOverride(stage, 'a', 'password', 'only-a88')
    expect(resolveParams(stage, 'a').password).toBe('only-a88')
    expect(missingParams(stage, [item('a')])).toEqual([])
  })

  it('still reports missing when only some files have an answer', () => {
    let stage = makeStage('unlock')
    stage = setOverride(stage, 'a', 'password', 'p')
    expect(missingParams(stage, [item('a'), item('b')]).map((s) => s.key)).toEqual(['password'])
  })

  it('treats a whitespace-only value as missing', () => {
    const stage = setDefault(makeStage('protect'), 'password', '   ')
    expect(missingParams(stage).map((s) => s.key)).toEqual(['password'])
  })

  it('treats a too-short password as missing, so the run is refused up front', () => {
    // The service rejects anything under 8 characters at runtime. Letting the
    // run start would execute every earlier stage and then fail on the last
    // one — exactly the waste preflight exists to prevent.
    const stage = setDefault(makeStage('protect'), 'password', 'short')
    expect(missingParams(stage).map((s) => s.key)).toEqual(['password'])
    expect(missingParams(stage, [item('a')]).map((s) => s.key)).toEqual(['password'])
  })

  it('treats a zero as an answer, not an absence', () => {
    const stage = setDefault(makeStage('compress'), 'targetKb', 0)
    expect(missingParams(stage)).toEqual([])
  })
})

function stageIsReadyOk(stage: StageConfig): boolean {
  return missingParams(stage).length === 0
}

describe('which settings are per-file at all', () => {
  it('offers per-file settings on a per-file operation', () => {
    expect(supportsPerFile('compress')).toBe(true)
    expect(supportsPerFile('split')).toBe(true)
    expect(perFileParams('compress').map((s) => s.key)).toContain('level')
  })

  it('offers none on a whole-batch operation', () => {
    // Merge consumes the entire set, so "a different setting for each file"
    // would have nothing to attach to.
    expect(supportsPerFile('merge')).toBe(false)
    expect(supportsPerFile('sort')).toBe(false)
  })

  it('hides batch-only fields from the per-file list', () => {
    const keys = perFileParams('protect').map((s) => s.key)
    expect(keys).not.toContain('password')
    expect(keys).not.toContain('allowPrinting')
  })

  it('keeps a genuinely per-file field even on a param with a default', () => {
    expect(perFileParams('crop').map((s) => s.key)).toContain('marginPercent')
  })
})

describe('output kinds', () => {
  it('maps a conversion target to what it produces', () => {
    expect(outputOf('convert', { target: 'pdf_to_excel' })).toBe('excel')
    expect(outputOf('convert', { target: 'pdf_to_jpg' })).toBe('image')
    expect(outputOf('convert', {})).toBe('word')
  })

  it('knows which ops are batch, fan-out or per-file', () => {
    expect(isBatchOp('merge')).toBe(true)
    expect(isBatchOp('select')).toBe(true)
    expect(isBatchOp('compress')).toBe(false)
    expect(isFanOutOp('split')).toBe(true)
    expect(isFanOutOp('compress')).toBe(false)
  })

  it('walks a chain to its final artifact', () => {
    const stages = [makeStage('compress'), makeStage('convert', { target: 'pdf_to_text' })]
    expect(currentArtifact(stages)).toBe('text')
  })

  it('lets a chain continue past a rename', () => {
    const stages = [makeStage('rename'), makeStage('compress')]
    expect(currentArtifact(stages)).toBe('pdf')
  })
})

describe('nextOptions', () => {
  it('suggests a first step when the flow is empty', () => {
    const suggested = nextOptions([]).filter((o) => o.suggested).map((o) => o.op)
    expect(suggested.length).toBeGreaterThan(0)
    expect(allowedNext([])).toContain('split')
  })

  it('offers only operations that can read the current artifact', () => {
    const allowed = allowedNext([makeStage('convert', { target: 'pdf_to_word' })])
    expect(allowed).toEqual([])
  })

  it('blocks unlock when nothing is locked', () => {
    const blocked = nextOptions([]).find((o) => o.op === 'unlock')
    expect(blocked?.allowed).toBe(false)
    expect(blocked?.reason).toMatch(/password-protected/)
  })

  it('allows unlock when the input is locked', () => {
    expect(allowedNext([], 'locked-pdf')).toContain('unlock')
  })

  it('refuses a second compress, and says why', () => {
    const blocked = nextOptions([makeStage('compress')]).find((o) => o.op === 'compress')
    expect(blocked?.allowed).toBe(false)
    expect(blocked?.reason).toMatch(/already in this flow/)
  })

  it('allows a second split, because splitting twice is not destructive', () => {
    expect(allowedNext([makeStage('split')])).toContain('split')
  })

  it('says plainly that nothing can follow a conversion', () => {
    const blocked = nextOptions([makeStage('convert', { target: 'pdf_to_excel' })])
      .find((o) => o.op === 'compress')
    expect(blocked?.allowed).toBe(false)
    expect(blocked?.reason).toMatch(/flow ends here/)
  })

  it('blocks a step after protect, naming the reason', () => {
    const blocked = nextOptions([makeStage('protect', { password: 'x' })]).find((o) => o.op === 'compress')
    expect(blocked?.allowed).toBe(false)
    expect(blocked?.reason).toMatch(/locked the file/)
  })

  it('marks an interactive operation as a hand-off rather than blocking it', () => {
    // Edit and OCR need a person — freehand drawing, and captured pages. The
    // builder offers them, but the runner will park on them rather than guess.
    expect(nextOptions([]).find((o) => o.op === 'edit')?.handoff).toBe(true)
    expect(nextOptions([]).find((o) => o.op === 'compress')?.handoff).toBe(false)
  })

  it('offers scanning first, because it is the only way to start a flow from nothing', () => {
    expect(FLOW_OPS).toContain('scan')
    expect(nextOptions([]).find((o) => o.op === 'scan')?.allowed).toBe(true)
  })

  it('does not offer scanning anywhere else, because nothing produces "nothing"', () => {
    // Enforced by the artifact type — scan reads `capture`, and no operation
    // outputs it — rather than by a rule the builder has to remember.
    expect(allowedNext([makeStage('compress')])).not.toContain('scan')
    expect(allowedNext([makeStage('split')])).not.toContain('scan')
  })

  it('says why scanning cannot follow another step', () => {
    const blocked = nextOptions([makeStage('compress')]).find((o) => o.op === 'scan')
    expect(blocked?.allowed).toBe(false)
    expect(blocked?.reason).toBeTruthy()
  })

  it('lists every operation exactly once', () => {
    const seen = nextOptions([]).map((o) => o.op)
    expect(new Set(seen).size).toBe(seen.length)
    expect(seen.sort()).toEqual([...FLOW_OPS].sort())
  })
})

describe('validateFlow', () => {
  it('accepts a sound chain', () => {
    expect(validateFlow([makeStage('split'), makeStage('compress'), makeStage('protect', { password: 'p' })])).toEqual([])
  })

  it('rejects an empty flow', () => {
    expect(validateFlow([])).toHaveLength(1)
  })

  it('rejects a step that cannot read the previous step’s output', () => {
    const problems = validateFlow([makeStage('convert', { target: 'pdf_to_text' }), makeStage('compress')])
    expect(problems).toHaveLength(1)
    expect(problems[0].index).toBe(1)
    expect(problems[0].message).toMatch(/text file/)
  })

  it('rejects a repeated cumulative-loss operation', () => {
    const problems = validateFlow([makeStage('crop'), makeStage('crop')])
    expect(problems[0].message).toMatch(/twice/)
  })

  it('reports the index so the builder can point at the offending step', () => {
    const problems = validateFlow([
      makeStage('protect', { password: 'p' }),
      makeStage('compress'),
      makeStage('repair'),
    ])
    expect(problems.map((p) => p.index)).toEqual([1])
  })
})

describe('relocateStage', () => {
  it('moves a step forward into a legal slot', () => {
    const stages = [makeStage('compress'), makeStage('compress')]
    void stages
    const start = [makeStage('split'), makeStage('stamps'), makeStage('repair')]
    const moved = relocateStage(start, 0, 2)
    expect(moved.stages.map((s) => s.op)).toEqual(['stamps', 'repair', 'split'])
    expect(moved.snapped).toBe(false)
    expect(validateFlow(moved.stages)).toEqual([])
  })

  it('moves a step backward', () => {
    const start = [makeStage('compress'), makeStage('split'), makeStage('organize')]
    const moved = relocateStage(start, 2, 0)
    expect(moved.stages.map((s) => s.op)).toEqual(['organize', 'compress', 'split'])
    expect(moved.landedAt).toBe(0)
  })

  it('snaps a terminal step to the end rather than dropping it somewhere illegal', () => {
    // Protect writes an encrypted PDF; nothing can read that, so it can only
    // ever be the last step. Dragging it to the front has to snap it back.
    const start = [makeStage('compress'), makeStage('protect', { password: 'p' })]
    const moved = relocateStage(start, 1, 0)
    expect(moved.stages.map((s) => s.op)).toEqual(['compress', 'protect'])
    expect(moved.snapped).toBe(true)
    expect(validateFlow(moved.stages)).toEqual([])
  })

  it('never leaves the chain invalid, whatever index it is dropped at', () => {
    const start = [makeStage('convert', { target: 'pdf_to_text' })]
    for (let to = 0; to <= 3; to += 1) {
      expect(validateFlow(relocateStage(start, 0, to).stages)).toEqual([])
    }
  })

  it('ignores a source index that does not exist', () => {
    const start = [makeStage('split')]
    expect(relocateStage(start, 9, 0).stages).toBe(start)
  })

  it('keeps every per-file override attached to its own step', () => {
    let compress = makeStage('compress')
    compress = setOverride(compress, 'file-a', 'level', 'extreme')
    const start: StageConfig[] = [makeStage('split'), makeStage('stamps'), compress]
    const moved = relocateStage(start, 2, 1)
    expect(moved.stages.map((s) => s.op)).toEqual(['split', 'compress', 'stamps'])
    expect(moved.stages[1].overrides['file-a']).toEqual({ level: 'extreme' })
  })
})

describe('nearestLegalSlot', () => {
  it('lands where asked when the step is legal there', () => {
    expect(nearestLegalSlot([makeStage('split')], 'compress', 1, 'pdf')).toBe(1)
  })

  it('starts a capture flow with a scan at the front', () => {
    expect(nearestLegalSlot([], 'scan', 0, 'capture')).toBe(0)
  })

  it('has nowhere legal for a scan once files are the input, so it stays put', () => {
    // Scan reads `capture` and no step outputs it: with a pdf start there is
    // no valid slot, and the caller falls back to the end (where validation
    // then says why it cannot go).
    expect(nearestLegalSlot([makeStage('compress')], 'scan', 1, 'pdf')).toBe(1)
  })

  it('walks back past a locked file for a step that needs an open PDF', () => {
    const stages = [makeStage('protect', { password: 'long-enough' })]
    expect(nearestLegalSlot(stages, 'compress', 1, 'pdf')).toBe(0)
  })
})

describe('page ranges', () => {
  it('reads a single page', () => {
    expect(parseRanges('5', 10)).toEqual([5])
  })

  it('reads an inclusive range', () => {
    expect(parseRanges('2-4', 10)).toEqual([2, 3, 4])
  })

  it('reads a mixed list, sorted and de-duplicated', () => {
    expect(parseRanges('4, 1-3, 4', 10)).toEqual([1, 2, 3, 4])
  })

  it('tolerates a reversed range rather than dropping it', () => {
    expect(parseRanges('4-2', 10)).toEqual([2, 3, 4])
  })

  it('clamps to the real page count', () => {
    expect(parseRanges('3-99', 5)).toEqual([3, 4, 5])
  })

  it('skips a typo instead of discarding the whole list', () => {
    expect(parseRanges('1, banana, 3', 10)).toEqual([1, 3])
  })

  it('returns nothing for input that names no real page', () => {
    expect(parseRanges('banana', 10)).toEqual([])
    expect(parseRanges('', 10)).toEqual([])
  })
})

describe('split groups', () => {
  it('makes one group per page', () => {
    expect(groupBoundsToPoints([[1], [2], [3]])).toEqual([1, 2])
  })

  it('makes one group per comma-separated chunk, even when they touch', () => {
    // "1-3, 4-6" is two files, not one — collapsing them would surprise anyone
    // splitting a document into sections.
    expect(parseRangeGroups('1-3, 4-6', 10)).toEqual([[1, 2, 3], [4, 5, 6]])
    expect(groupBoundsToPoints(parseRangeGroups('1-3, 4-6', 10))).toEqual([3])
  })

  it('drops groups that name no real page', () => {
    expect(parseRangeGroups('1-2, 50-60', 10)).toEqual([[1, 2]])
  })

  it('produces no cut points when there is only one group', () => {
    expect(groupBoundsToPoints([[1, 2, 3]])).toEqual([])
  })
})

describe('defaultParams', () => {
  it('fills every declared field', () => {
    expect(defaultParams('split')).toMatchObject({ mode: 'every-page', n: 2 })
  })

  it('leaves a required field undefined rather than inventing one', () => {
    expect(defaultParams('protect').password).toBeUndefined()
  })

  it('gives every palette operation a fresh object', () => {
    const a = defaultParams('compress')
    a.level = 'mutated'
    expect(defaultParams('compress').level).toBe('recommended')
  })
})

describe('which steps have to see the whole batch', () => {
  it('runs merge, sort, rename and export once per stage', () => {
    // Merge file-by-file would give N copies of a one-page merge; rename has to
    // see every name to deduplicate them; export zips the set.
    for (const op of ['merge', 'sort', 'rename', 'export'] as const) {
      expect(needsWholeSet(op), op).toBe(true)
    }
  })

  it('runs everything else one file at a time, so a failure lands on a file', () => {
    for (const op of ['compress', 'split', 'organize', 'stamps', 'metadata', 'select'] as const) {
      expect(needsWholeSet(op), op).toBe(false)
    }
  })
})

describe('parsePageOrder', () => {
  it('keeps the order the user typed', () => {
    // Sorting an explicit order would turn every reorder into a silent no-op.
    expect(parsePageOrder('3, 1, 2', 5)).toEqual([3, 1, 2])
  })

  it('drops a page listed twice', () => {
    expect(parsePageOrder('2, 2, 1', 5)).toEqual([2, 1])
  })

  it('drops pages the document does not have', () => {
    expect(parsePageOrder('1, 99, 0', 3)).toEqual([1])
  })

  it('reads whitespace as a separator too', () => {
    expect(parsePageOrder('3 1 2', 5)).toEqual([3, 1, 2])
  })

  it('returns nothing for input that names no real page', () => {
    expect(parsePageOrder('banana', 5)).toEqual([])
  })
})

describe('unanswerableParams', () => {
  it('has nothing to say about a step with no required fields', () => {
    expect(unanswerableParams(makeStage('compress'), true)).toEqual([])
    expect(unanswerableParams(makeStage('compress'), false)).toEqual([])
  })

  it('flags a first-stage required field with no answer', () => {
    expect(unanswerableParams(makeStage('protect'), true).map((s) => s.key)).toEqual(['password'])
  })

  it('accepts a batch default as an answer', () => {
    expect(unanswerableParams(setDefault(makeStage('protect'), 'password', 'long-enough'), true)).toEqual([])
  })

  it('flags a first-stage password that is too short to ever succeed', () => {
    expect(unanswerableParams(setDefault(makeStage('protect'), 'password', 'short'), true).map((s) => s.key))
      .toEqual(['password'])
  })

  it('only asks about the first stage when per item', () => {
    // A later stage's items do not exist yet, so a single override is enough
    // for the flow to be worth saving.
    const stage = setOverride(makeStage('protect'), 'a-file', 'password', 'p')
    expect(unanswerableParams(stage, false)).toEqual([])
    expect(unanswerableParams(stage, true).map((s) => s.key)).toEqual(['password'])
  })
})

describe('a flow that begins by scanning', () => {
  const scanFirst = () => [makeStage('scan'), makeStage('compress'), makeStage('rename')]

  it('is a valid chain', () => {
    expect(validateFlow(scanFirst(), 'capture')).toEqual([])
  })

  it('is invalid when treated as starting from files', () => {
    // The same chain read from a PDF has nowhere to put the scan step, which is
    // exactly the mistake that would be made if the start kind were guessed.
    expect(validateFlow(scanFirst(), 'pdf').length).toBeGreaterThan(0)
  })

  it('produces PDFs, so everything downstream can act on them', () => {
    expect(currentArtifact(scanFirst(), 'capture')).toBe('pdf')
    expect(allowedNext([makeStage('scan')], 'capture')).toEqual(
      expect.arrayContaining(['compress', 'rename', 'merge', 'split'])
    )
  })

  it('needs nothing loaded first', () => {
    expect(needsNoInput(scanFirst())).toBe(true)
  })

  it('leaves a flow that does not scan needing files', () => {
    expect(needsNoInput([makeStage('compress')])).toBe(false)
  })

  it('treats the scan step as interactive, because pointing a camera is a person', () => {
    expect(getOp('scan').interactive).toBe(true)
    expect(getOp('scan').toolId).toBe('batchScan')
  })

  it('asks the scanner for the size and filter the user chose', () => {
    const keys = paramsFor('scan').map((s) => s.key)
    expect(keys).toContain('targetKb')
    expect(keys).toContain('filter')
    expect(keys).toContain('nameTemplate')
  })
})

describe('startArtifactFor', () => {
  it('is plain PDF with ordinary inputs', () => {
    expect(startArtifactFor([makeStage('compress')], [{ encrypted: false }])).toBe('pdf')
  })

  it('is locked when any input is locked', () => {
    expect(startArtifactFor([makeStage('unlock')], [{ encrypted: false }, { encrypted: true }]))
      .toBe('locked-pdf')
  })

  it('is capture when the flow opens by scanning', () => {
    expect(startArtifactFor([makeStage('scan'), makeStage('compress')], [])).toBe('capture')
  })

  it('ignores locked inputs when the flow scans, which reads nothing', () => {
    expect(startArtifactFor([makeStage('scan')], [{ encrypted: true }])).toBe('capture')
  })
})
