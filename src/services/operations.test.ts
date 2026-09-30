import { describe, it, expect } from 'vitest'
import { OPERATIONS, isOp, getOp, type OpId, type OpGroup } from './operations'
import { FLOW_OPS } from './flowGraph'

const GROUPS: OpGroup[] = ['Fix', 'Shape', 'Size', 'Mark up', 'Info', 'Name', 'Finish']

describe('operation registry', () => {
  it('every flowable op is fully described', () => {
    for (const id of FLOW_OPS) {
      const op = getOp(id)
      expect(op, `${id} missing`).toBeDefined()
      expect(op.id).toBe(id)
      expect(op.label.length).toBeGreaterThan(0)
      expect(op.summary.length).toBeGreaterThan(0)
      expect(GROUPS, `${id} has an unknown group`).toContain(op.group)
      expect(['lossless', 'lossy', 'destructive']).toContain(op.impact)
      expect(typeof op.terminal).toBe('boolean')
      expect(typeof op.supportsProgress).toBe('boolean')
      expect(typeof op.supportsCancel).toBe('boolean')
    }
  })

  it('only accepts a real ToolId for ops that need interactive UI', () => {
    const valid = new Set([
      'dashboard', 'help', 'split', 'merge', 'organize', 'convert', 'scan', 'edit',
      'security', 'forms', 'stamps', 'compress', 'crop', 'repair', 'meta', 'batchScan',
      'founder', 'guide', 'guides', 'legal'
    ])
    for (const op of Object.values(OPERATIONS)) {
      if (op.toolId) expect(valid.has(op.toolId), `${op.id} -> bad toolId ${op.toolId}`).toBe(true)
    }
  })

  it('marks only genuinely destructive operations as terminal', () => {
    // Protect/flatten/convert end a flow. Crop and compress do not.
    for (const id of ['protect', 'forms', 'convert', 'split', 'export'] as OpId[]) {
      expect(OPERATIONS[id].terminal, `${id} should be terminal`).toBe(true)
    }
    for (const id of ['merge', 'organize', 'crop', 'compress', 'stamps', 'metadata'] as OpId[]) {
      expect(OPERATIONS[id].terminal, `${id} should not be terminal`).toBe(false)
    }
  })

  it('knows which operations tolerate an encrypted input', () => {
    const accepting = Object.values(OPERATIONS).filter((o) => o.acceptsEncrypted).map((o) => o.id)
    expect(accepting).toContain('unlock')
    expect(accepting).toContain('repair')
    // Everything else goes through the shared loader, which throws.
    expect(accepting).not.toContain('compress')
    expect(accepting).not.toContain('merge')
  })

  it('isOp only accepts known ids', () => {
    expect(isOp('merge')).toBe(true)
    expect(isOp('nope')).toBe(false)
  })

  it('marks the new operations with the impact they actually have', () => {
    // Rename touches no bytes; Select and Sort only reorder or drop items.
    // Calling any of them destructive would block them from mid-flow for no
    // reason, and calling them lossy would refuse a second pass for no reason.
    for (const id of ['rename', 'select', 'sort'] as OpId[]) {
      expect(OPERATIONS[id].impact).toBe('lossless')
      expect(OPERATIONS[id].terminal).toBe(false)
      expect(OPERATIONS[id].interactive).toBeUndefined()
    }
  })

  it('marks edit and OCR as the hand-offs they are', () => {
    // Both need a person: freehand drawing, and captured paper. A flow must
    // park on them rather than invent a drawing or a scan.
    expect(OPERATIONS.edit.interactive).toBe(true)
    expect(OPERATIONS.ocr.interactive).toBe(true)
    expect(OPERATIONS.sign.interactive).toBeUndefined()
  })
})
