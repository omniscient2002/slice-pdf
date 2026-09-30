import type { ToolId } from '../types'

/**
 * How an operation changes the document. This is the single most important
 * piece of metadata in the app: it is what stops a flow from doing something
 * quietly destructive.
 *
 * - `lossless`     structure/metadata only; the original page content survives
 *                  byte-for-byte (merge, split, organize, crop, stamps, sign…)
 * - `lossy`        the document degrades but stays a usable PDF (compression,
 *                  OCR, re-typeset conversions)
 * - `destructive`  the output is not a PDF any more, or interactivity is
 *                  destroyed. Cannot be followed by another PDF operation.
 */
export type OpImpact = 'lossless' | 'lossy' | 'destructive'

export type OpId =
  | 'merge' | 'split' | 'organize' | 'crop'
  | 'compress' | 'stamps' | 'edit' | 'ocr'
  | 'repair' | 'metadata' | 'protect' | 'unlock'
  | 'convert' | 'scan' | 'sign' | 'forms'
  | 'rename' | 'select' | 'sort'
  | 'export'

/** Groups used to organise the operation picker in the flow builder. */
export type OpGroup = 'Fix' | 'Shape' | 'Size' | 'Mark up' | 'Info' | 'Name' | 'Finish'

export interface OpDescriptor {
  id: OpId
  /** Human label used in the flow builder. */
  label: string
  /** One-line description of what it does to the file. */
  summary: string
  group: OpGroup
  impact: OpImpact
  /** A destructive operation must be the final step of a flow. */
  terminal: boolean
  /**
   * Needs a person in the loop (drawing a signature, hand-cropping, annotating).
   * An unattended flow must stop and hand off to the UI here rather than guess.
   */
  interactive?: boolean
  /**
   * Accepts an encrypted input. Almost nothing does: the shared loader throws
   * on encrypted PDFs, so `unlock` must run first when the input is locked.
   */
  acceptsEncrypted?: boolean
  supportsProgress: boolean
  supportsCancel: boolean
  /** Tool to open when the operation needs interactive UI. */
  toolId?: ToolId
  /**
   * Running this twice compounds the loss (compression is cumulative). The
   * guardrails refuse a flow that repeats such an operation.
   */
  repeatable?: boolean
}

const d = (o: OpDescriptor): OpDescriptor => o

/**
 * The single source of truth for what every operation does. Previously this
 * knowledge was implicit in each view's event handler, which is why the batch
 * flow could compress the same document twice and a protected file could be
 * fed into a tool that could not read it.
 */
export const OPERATIONS: Record<OpId, OpDescriptor> = {
  merge: d({
    id: 'merge', label: 'Merge', summary: 'Combine several PDFs into one',
    group: 'Shape',
    impact: 'lossless', terminal: false, supportsProgress: true, supportsCancel: true,
    toolId: 'merge', repeatable: true
  }),
  split: d({
    id: 'split', label: 'Split', summary: 'Cut a PDF into separate documents',
    group: 'Shape',
    impact: 'lossless', terminal: true, supportsProgress: true, supportsCancel: true,
    toolId: 'split', repeatable: true
  }),
  organize: d({
    id: 'organize', label: 'Organize', summary: 'Reorder, rotate or delete pages',
    group: 'Shape',
    impact: 'lossless', terminal: false, supportsProgress: true, supportsCancel: true,
    toolId: 'organize', repeatable: true
  }),
  crop: d({
    id: 'crop', label: 'Crop', summary: 'Trim the visible area of pages. Does NOT delete content',
    group: 'Shape',
    impact: 'lossless', terminal: false, supportsProgress: true, supportsCancel: true,
    toolId: 'crop', repeatable: false
  }),
  compress: d({
    id: 'compress', label: 'Compress', summary: 'Reduce file size. Loss compounds if repeated',
    group: 'Size',
    impact: 'lossy', terminal: false, supportsProgress: true, supportsCancel: true,
    toolId: 'compress', repeatable: false
  }),
  stamps: d({
    id: 'stamps', label: 'Stamp', summary: 'Add a watermark, page numbers or labels',
    group: 'Mark up',
    impact: 'lossless', terminal: false, supportsProgress: false, supportsCancel: false,
    toolId: 'stamps', repeatable: true
  }),
  edit: d({
    id: 'edit', label: 'Edit', summary: 'Add text, highlights, shapes and drawings',
    group: 'Mark up',
    impact: 'lossless', terminal: false, supportsProgress: false, supportsCancel: false,
    interactive: true, toolId: 'edit', repeatable: true
  }),
  ocr: d({
    id: 'ocr', label: 'OCR', summary: 'Add a searchable text layer to scanned pages',
    group: 'Size',
    impact: 'lossy', terminal: false, supportsProgress: true, supportsCancel: false,
    // Recognition needs the pages rasterised and the language chosen against
    // what is actually on them. The runner hands this off rather than guessing
    // a language and reporting a text layer nobody can read.
    interactive: true, toolId: 'scan', repeatable: true
  }),
  repair: d({
    id: 'repair', label: 'Repair', summary: 'Rebuild a damaged PDF. Best-effort; may lose pages',
    group: 'Fix',
    impact: 'lossless', terminal: false, supportsProgress: true, supportsCancel: true,
    acceptsEncrypted: true, toolId: 'repair', repeatable: false
  }),
  metadata: d({
    id: 'metadata', label: 'Metadata', summary: 'View or clear document properties',
    group: 'Info',
    impact: 'lossless', terminal: false, supportsProgress: true, supportsCancel: true,
    toolId: 'meta', repeatable: true
  }),
  protect: d({
    id: 'protect', label: 'Protect', summary: 'Encrypt with a password. Must be the last step',
    group: 'Finish',
    impact: 'destructive', terminal: true, supportsProgress: false, supportsCancel: false,
    toolId: 'security', repeatable: false
  }),
  unlock: d({
    id: 'unlock', label: 'Unlock', summary: 'Remove an existing password. Must be the first step',
    group: 'Fix',
    impact: 'lossless', terminal: false, supportsProgress: false, supportsCancel: false,
    acceptsEncrypted: true, toolId: 'security', repeatable: false
  }),
  convert: d({
    id: 'convert', label: 'Convert', summary: 'Change format. The output may not be a PDF',
    group: 'Finish',
    impact: 'destructive', terminal: true, supportsProgress: true, supportsCancel: true,
    toolId: 'convert', repeatable: true
  }),
  scan: d({
    id: 'scan', label: 'Scan', summary: 'Capture paper into a PDF, one document per stack',
    group: 'Fix',
    impact: 'lossless', terminal: false, supportsProgress: false, supportsCancel: false,
    // Pointing a camera at paper is a person, not a setting. The flow hands off
    // to the batch scanner and picks the captured documents back up.
    interactive: true, toolId: 'batchScan', repeatable: true
  }),
  rename: d({
    id: 'rename', label: 'Rename', summary: 'Name each result by a rule, or by hand',
    group: 'Name',
    impact: 'lossless', terminal: false, supportsProgress: false, supportsCancel: false,
    repeatable: true
  }),
  select: d({
    id: 'select', label: 'Select', summary: 'Keep only the files or pages that match',
    group: 'Shape',
    impact: 'lossless', terminal: false, supportsProgress: false, supportsCancel: false,
    repeatable: true
  }),
  sort: d({
    id: 'sort', label: 'Sort', summary: 'Put the batch in order before merging',
    group: 'Shape',
    impact: 'lossless', terminal: false, supportsProgress: false, supportsCancel: false,
    repeatable: true
  }),
  sign: d({
    id: 'sign', label: 'Sign', summary: 'Place a signature and fill form fields',
    group: 'Mark up',
    impact: 'lossless', terminal: false, supportsProgress: false, supportsCancel: false,
    toolId: 'forms', repeatable: true
  }),
  forms: d({
    id: 'forms', label: 'Flatten forms', summary: 'Bake form fields into page content, permanently',
    group: 'Mark up',
    impact: 'destructive', terminal: true, supportsProgress: false, supportsCancel: false,
    toolId: 'forms', repeatable: false
  }),
  export: d({
    id: 'export', label: 'Export', summary: 'Package the finished files',
    group: 'Finish',
    impact: 'lossless', terminal: true, supportsProgress: false, supportsCancel: false,
    repeatable: true
  })
}

export function isOp(id: string): id is OpId {
  return Object.prototype.hasOwnProperty.call(OPERATIONS, id)
}

export function getOp(id: OpId): OpDescriptor {
  return OPERATIONS[id]
}
