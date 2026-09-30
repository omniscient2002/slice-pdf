import { describe, it, expect } from 'vitest'
import { artifactFor, limitedNote, nextActionsFor, type NextAction } from './nextActions'
import type { ProcessedOutput } from '../types'

/**
 * What you may do with a result you have just produced.
 *
 * The whole point of the restriction is that a wrong option is worse than a
 * missing one: offering "Unlock" on a file with no password, or a page orderer
 * on a Word document, teaches nothing and costs a click to find out. These
 * tests are the restriction table, written down.
 */

let counter = 0
function output(type = 'application/pdf', name = 'out.pdf'): ProcessedOutput {
  counter += 1
  return { id: `o${counter}`, name, bytes: new Uint8Array(10), type }
}

const ops = (actions: NextAction[]) => actions.map((a) => a.op)
const labels = (actions: NextAction[]) => actions.map((a) => a.label)

describe('artifactFor', () => {
  it('reads a PDF', () => {
    expect(artifactFor([output('application/pdf')])).toBe('pdf')
  })

  it('reads an encrypted result as locked', () => {
    expect(artifactFor([output('application/pdf')], true)).toBe('locked-pdf')
  })

  it('reads the other formats the Convert tool produces', () => {
    const cases: [string, string][] = [
      ['application/zip', 'archive'],
      ['text/plain', 'text'],
      ['text/html', 'html'],
      ['image/jpeg', 'image'],
      ['image/png', 'image'],
      ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'word'],
      ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'excel'],
      ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'presentation'],
    ]
    for (const [type, artifact] of cases) {
      expect(artifactFor([output(type)]), type).toBe(artifact)
    }
  })

  it('treats an unknown type as a PDF rather than inventing a dead end', () => {
    // A type the app has not seen before should not silently disable every
    // follow-up; the safe reading is the one the tool actually produced.
    expect(artifactFor([output('application/octet-stream')])).toBe('pdf')
  })

  it('treats no results as nothing to decide', () => {
    expect(artifactFor([])).toBe('pdf')
  })

  it('decides from one result for the whole set', () => {
    // Twelve files where one is locked is not "locked": the other eleven would
    // throw in every tool the row offers.
    expect(artifactFor([output(), output('application/pdf', 'b.pdf'), output('application/pdf', 'c.pdf')]))
      .toBe('pdf')
  })
})

describe('after a plain PDF operation', () => {
  const actions = nextActionsFor([output()])

  it('offers compress first, since it is the common next move', () => {
    expect(ops(actions)[0]).toBe('compress')
  })

  it('offers the operations that genuinely apply', () => {
    const offered = ops(actions)
    for (const op of ['compress', 'merge', 'split', 'organize', 'stamps', 'protect', 'convert']) {
      expect(offered, op).toContain(op)
    }
  })

  it('does not offer unlock, because the file is not locked', () => {
    expect(ops(actions)).not.toContain('unlock')
  })

  it('does not offer anything with no tool to open it in', () => {
    // Rename, Select and Sort exist only inside the flow builder, so offering
    // them here would send the user nowhere.
    for (const op of ['rename', 'select', 'sort']) {
      expect(ops(actions), op).not.toContain(op)
    }
  })

  it('marks exactly three of them as suggested', () => {
    expect(actions.filter((a) => a.suggested)).toHaveLength(3)
    expect(actions.filter((a) => !a.suggested).length).toBeGreaterThan(0)
  })

  it('puts every suggested action before every other one', () => {
    const firstRest = actions.findIndex((a) => !a.suggested)
    expect(actions.slice(firstRest).every((a) => !a.suggested)).toBe(true)
  })

  it('gives every action a tool and an explanation', () => {
    for (const action of actions) {
      expect(action.tool, action.op).toBeTruthy()
      expect(action.why.length, action.op).toBeGreaterThan(0)
    }
  })
})

describe('after a merge, the source tool steers the ranking', () => {
  it('leads with what merging usually leads to', () => {
    const actions = nextActionsFor([output()], 'merge')
    const top = ops(actions).slice(0, 3)
    // The generic order already puts compress first, so the boost is visible on
    // the follow-ups merge itself recommends.
    expect(top).toContain('split')
    expect(ops(actions).indexOf('split')).toBeLessThan(ops(actions).indexOf('protect'))
  })

  it('differs from an unrelated source tool', () => {
    const afterMerge = ops(nextActionsFor([output()], 'merge'))
    const afterRepair = ops(nextActionsFor([output()], 'repair'))
    expect(afterMerge).not.toEqual(afterRepair)
  })
})

describe('after protecting a file', () => {
  const actions = nextActionsFor([output('application/pdf', 'protected.pdf')], 'security', true)

  it('offers unlock first, because that is the only way forward', () => {
    expect(ops(actions)[0]).toBe('unlock')
  })

  it('does not offer anything that needs to read an unlocked PDF', () => {
    // Every one of these throws on an encrypted file. Offering them would send
    // the user to a tool that immediately errors.
    for (const op of ['compress', 'merge', 'split', 'stamps', 'organize', 'crop', 'convert']) {
      expect(ops(actions), op).not.toContain(op)
    }
  })

  it('offers unlock and nothing else, because nothing else can read it', () => {
    // One chip, no dropdown. Offering a second option that would immediately
    // error would be worse than offering none.
    expect(ops(actions)).toEqual(['unlock'])
    expect(actions.filter((a) => a.suggested)).toHaveLength(1)
  })

  it('says why there is only one thing to do', () => {
    expect(limitedNote('locked-pdf', actions.length)).toMatch(/unlocked file/i)
  })

  it('offers unlock even though unlock is not a follow-up for a plain PDF', () => {
    expect(ops(nextActionsFor([output()]))).not.toContain('unlock')
  })
})

describe('after a conversion', () => {
  it('offers the way back to PDF for a Word document', () => {
    const actions = nextActionsFor(
      [output('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'doc.docx')],
      'convert'
    )
    expect(ops(actions)).toEqual(['convert'])
    expect(labels(actions)).toEqual(['Back to PDF'])
  })

  it('needs no note when a single real choice is offered', () => {
    // One clear button is not a dead end, and a warning beside it would only
    // make the user doubt the button.
    const actions = nextActionsFor([output('application/msword', 'x.doc')])
    expect(labels(actions)).toEqual(['Back to PDF'])
    expect(limitedNote(artifactFor([output('application/msword')]), actions.length)).toBeNull()
  })

  it('offers the way back for a spreadsheet and a deck too', () => {
    for (const type of [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'image/jpeg',
    ]) {
      expect(ops(nextActionsFor([output(type)])), type).toEqual(['convert'])
    }
  })

  it('offers nothing further for a text file, and says why', () => {
    const outputs = [output('text/plain', 'notes.txt')]
    const actions = nextActionsFor(outputs, 'convert')
    // Export is the only thing, and it has no tool to open.
    expect(actions).toEqual([])
    expect(limitedNote(artifactFor(outputs), actions.length)).toMatch(/text file/i)
  })

  it('offers nothing further for a zip, and says why', () => {
    const outputs = [output('application/zip', 'results.zip')]
    const actions = nextActionsFor(outputs)
    expect(actions).toEqual([])
    expect(limitedNote(artifactFor(outputs), actions.length)).toMatch(/already a zip/i)
  })

  it('offers nothing for HTML, and does not pretend it can convert back', () => {
    const outputs = [output('text/html', 'page.html')]
    expect(nextActionsFor(outputs)).toEqual([])
    expect(limitedNote(artifactFor(outputs), 0)).toMatch(/web page/i)
  })
})

describe('when a step produced many files', () => {
  const many = () => Array.from({ length: 12 }, (_, i) => output('application/pdf', `part${i}.pdf`))

  it('says how many files an action would apply to', () => {
    const actions = nextActionsFor(many(), 'split')
    expect(labels(actions)).toContain('Compress all 12 files')
  })

  it('drops the operations where one setting for all of them is not a decision', () => {
    // "Split these twelve into sections" is twelve decisions, not one, and
    // offering it would produce twelve wrong files rather than an error.
    const offered = ops(nextActionsFor(many(), 'split'))
    expect(offered).not.toContain('split')
    expect(offered).not.toContain('organize')
  })

  it('keeps the operations that genuinely work on a whole batch', () => {
    const offered = ops(nextActionsFor(many(), 'split'))
    for (const op of ['compress', 'protect', 'stamps', 'merge']) {
      expect(offered, op).toContain(op)
    }
  })

  it('offers those operations for a single result too', () => {
    const single = ops(nextActionsFor([output()]))
    expect(single).toContain('split')
    expect(single).toContain('organize')
  })

  it('labels a single result with "it", not a count', () => {
    expect(labels(nextActionsFor([output()]))).toContain('Compress it')
  })

  it('still returns nothing for no results', () => {
    expect(nextActionsFor([])).toEqual([])
  })
})

describe('interactive operations', () => {
  it('marks the ones that need a person', () => {
    const actions = nextActionsFor([output()])
    const interactive = actions.filter((a) => a.interactive).map((a) => a.op)
    expect(interactive).toContain('edit')
    expect(interactive).not.toContain('compress')
  })

  it('does not let an interactive operation take a whole batch', () => {
    const many = Array.from({ length: 6 }, (_, i) => output('application/pdf', `p${i}.pdf`))
    expect(ops(nextActionsFor(many))).not.toContain('edit')
  })
})

describe('ranking is stable', () => {
  it('gives the same order for the same input', () => {
    const first = ops(nextActionsFor([output()], 'merge'))
    const second = ops(nextActionsFor([output()], 'merge'))
    expect(first).toEqual(second)
  })

  it('ignores a source tool it has no opinion about', () => {
    const withUnknown = ops(nextActionsFor([output()], 'dashboard' as never))
    const withNone = ops(nextActionsFor([output()]))
    expect(withUnknown).toEqual(withNone)
  })
})

describe('limitedNote', () => {
  it('says nothing when there is a real choice', () => {
    expect(limitedNote('pdf', 5)).toBeNull()
  })

  it('says nothing for a PDF with no note needed', () => {
    expect(limitedNote('pdf', 1)).toBeNull()
  })
})
