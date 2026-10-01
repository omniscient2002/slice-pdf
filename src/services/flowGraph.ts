import { getOp, type OpId } from './operations'
import type { Arity, EditorKind, FlowItem, ResolvedParams, StageConfig } from './flowTypes'

/**
 * What a flow is allowed to do, and why.
 *
 * Two ideas carry this file. First, *types*: every operation declares what it
 * accepts and what it writes, so the builder can refuse to offer a step that
 * could never work rather than letting the user discover it after a long run.
 * Second, *two layers of settings*: a stage carries `defaults` for the batch and
 * `overrides` for individual items, which is what makes "open each PDF and
 * decide for itself" expressible at all.
 */

/** The kind of artifact travelling down a pipeline. */
export type ArtifactKind =
  | 'capture' | 'pdf' | 'locked-pdf' | 'image' | 'word' | 'excel' | 'presentation' | 'html'
  | 'text' | 'archive'

export const ARTIFACT_LABEL: Record<ArtifactKind, string> = {
  // "Nothing yet." Only a capture step can read this, which is what makes a
  // capture step legal only at the front of a flow — enforced by the type
  // rather than by a rule anyone can forget to apply.
  'capture': 'scanned pages',
  'pdf': 'PDF',
  'locked-pdf': 'password-protected PDF',
  'image': 'image',
  'word': 'Word document',
  'excel': 'Excel spreadsheet',
  'presentation': 'PowerPoint deck',
  'html': 'web page',
  'text': 'text file',
  'archive': 'zip archive',
}

/** Operations available in the builder, in palette order. */
export const FLOW_OPS: OpId[] = [
  'scan',
  'repair', 'unlock',
  'select', 'sort',
  'merge', 'split', 'organize', 'crop',
  'compress',
  'stamps', 'sign', 'forms', 'edit', 'ocr',
  'metadata', 'rename',
  'convert', 'protect', 'export',
]

export type ParamType = 'text' | 'password' | 'number' | 'select' | 'toggle' | 'textarea'

export interface ParamSpec {
  key: string
  label: string
  type: ParamType
  options?: { value: string; label: string }[]
  default?: string | number | boolean
  help?: string
  required?: boolean
  min?: number
  max?: number
  /**
   * Minimum string length for an answer to count. Only Protect uses this: the
   * service refuses anything shorter, so a flow that allowed it would run every
   * earlier stage and then fail on the last one. Must match MIN_PASSWORD_LENGTH
   * in pdfSecurity.ts.
   */
  minLength?: number
  placeholder?: string
  /** Shown only when another field holds this value. */
  showWhen?: { key: string; equals: string }
  /**
   * Whether this setting is meaningful to vary per file.
   *
   * Defaults to true for `each`/`spread` operations. Set false for fields where
   * a per-file value would be meaningless — a batch watermark colour, a merge
   * tolerance — so the inspector does not offer a column that cannot mean
   * anything. Purely advisory: the runtime resolves whatever is present.
   */
  perFile?: boolean
  /** Rendered as a slider rather than a number box. */
  step?: number
}

export interface Signature {
  /** Artifact kinds this step can read. */
  input: ArtifactKind[]
  /** Artifact kind it writes. */
  output: ArtifactKind
  /** The batch-level settings this step asks the user for. */
  defaults?: ParamSpec[]
  /** Only usable once per flow (loss compounds, or the step is one-shot). */
  once?: boolean
  /** How the step consumes its input. See `Arity`. */
  arity?: Arity
  /** Rich editor the inspector opens for this step. */
  editor?: EditorKind
  /** Flag this step sets on its items, so a repeat can be refused. */
  setsFlag?: string
}

const SIGNATURES: Partial<Record<OpId, Signature>> = {
  repair: { input: ['pdf', 'locked-pdf'], output: 'pdf', once: true },

  unlock: {
    input: ['locked-pdf'], output: 'pdf', once: true,
    defaults: [
      { key: 'password', label: 'Current password', type: 'password', required: true, perFile: false,
        help: 'One password unlocks every file. If your files have different passwords, set them individually in the stage.' },
    ],
  },

  select: {
    input: ['pdf'], output: 'pdf', arity: 'filter', editor: 'nameField',
    defaults: [
      {
        key: 'rule', label: 'Keep items where', type: 'select', default: 'all', perFile: false,
        options: [
          { value: 'all', label: 'Everything passes' },
          { value: 'pages-max', label: 'Page count is at most' },
          { value: 'pages-min', label: 'Page count is at least' },
          { value: 'size-max', label: 'Size is at most (KB)' },
          { value: 'name-contains', label: 'Name contains' },
          { value: 'name-matches', label: 'Name matches (regex)' },
          { value: 'manual', label: 'I choose, per file' },
        ],
        help: 'Anything filtered out leaves the flow here. Later stages never see it.',
      },
      { key: 'value', label: 'Value', type: 'text', default: '', showWhen: { key: 'rule', equals: 'pages-max' } },
      { key: 'value', label: 'Value', type: 'text', default: '', showWhen: { key: 'rule', equals: 'pages-min' } },
      { key: 'value', label: 'Kilobytes', type: 'number', default: 500, showWhen: { key: 'rule', equals: 'size-max' } },
      { key: 'value', label: 'Text', type: 'text', default: '', showWhen: { key: 'rule', equals: 'name-contains' } },
      { key: 'value', label: 'Pattern', type: 'text', default: '', showWhen: { key: 'rule', equals: 'name-matches' },
        help: 'A regular expression. Leave a file out of the pattern to keep it.' },
      { key: 'keep', label: 'Keep this one?', type: 'toggle', default: true, perFile: false,
        showWhen: { key: 'rule', equals: 'manual' } },
    ],
  },

  sort: {
    input: ['pdf'], output: 'pdf', arity: 'all',
    defaults: [
      {
        key: 'by', label: 'Order by', type: 'select', default: 'name', perFile: false,
        options: [
          { value: 'name', label: 'Filename' },
          { value: 'pages', label: 'Page count' },
          { value: 'size', label: 'Size' },
          { value: 'origin', label: 'Original file' },
          { value: 'depth', label: 'How many splits deep' },
        ],
        help: 'Order only matters if a Merge follows — it decides the page order of the merged document.',
      },
      {
        key: 'direction', label: 'Direction', type: 'select', default: 'asc', perFile: false,
        options: [
          { value: 'asc', label: 'Ascending' },
          { value: 'desc', label: 'Descending' },
        ],
      },
    ],
  },

  merge: {
    input: ['pdf'], output: 'pdf', arity: 'all',
    defaults: [
      {
        key: 'normalizeToA4', label: 'Resize every page to A4', type: 'toggle', default: false, perFile: false,
        help: 'Useful when the merged files came from different scanners.',
      },
    ],
  },

  /**
   * Capture paper into one document per stack.
   *
   * Reads `capture` — the "nothing yet" artifact — so this can only ever be the
   * first step. Every other operation reads a PDF, and a PDF cannot be produced
   * from thin air, so once anything has run this step stops being offered. That
   * is a type rule rather than a special case in the builder, so there is no
   * way to drag a capture step into the middle of a flow and have it fail at
   * run time.
   */
  scan: {
    input: ['capture'], output: 'pdf', arity: 'spread',
    editor: 'pagePicker',
    defaults: [
      {
        key: 'targetKb', label: 'Target size per document (KB)', type: 'number',
        default: 240, min: 20, max: 5000, step: 10,
        help: 'Each stack of pages is compressed toward this size by resizing and re-encoding, which is what makes a scan readable on a phone rather than 4MB per page.',
      },
      {
        key: 'filter', label: 'Scan filter', type: 'select', default: 'color',
        options: [
          { value: 'color', label: 'Colour' },
          { value: 'magic', label: 'Magic — enhance and pick document edges' },
          { value: 'grayscale', label: 'Greyscale — smaller, still legible' },
          { value: 'bw', label: 'Black and white — smallest' },
        ],
        help: 'Greyscale and black-and-white cut the size again on top of the target, at the cost of colour documents.',
      },
      {
        key: 'nameTemplate', label: 'Name each document', type: 'text',
        default: 'Document_{index}', placeholder: 'Document_{index}',
        help: 'Tokens work here too: {index} {date} {pages}. You can rename every document afterwards too.',
      },
    ],
  },

  split: {
    input: ['pdf'], output: 'pdf', arity: 'spread', editor: 'pagePicker',
    defaults: [
      {
        key: 'mode', label: 'Split into', type: 'select', default: 'every-page',
        options: [
          { value: 'every-page', label: 'One file per page' },
          { value: 'every-n', label: 'Groups of N pages' },
          { value: 'cut-at', label: 'Cut at the pages I name' },
          { value: 'ranges', label: 'Only these pages, as separate files' },
        ],
        help: 'Set this for the whole batch, or open the step and choose per file.',
      },
      { key: 'n', label: 'Pages per file', type: 'number', default: 2, min: 2, max: 5000,
        showWhen: { key: 'mode', equals: 'every-n' } },
      {
        key: 'ranges', label: 'Cut after these pages', type: 'text', placeholder: '3, 8, 12', perFile: true,
        help: 'Each number is a page to cut after. Every page ends up in exactly one file.',
        showWhen: { key: 'mode', equals: 'cut-at' },
      },
      {
        key: 'ranges', label: 'These pages only', type: 'text', placeholder: '1-3, 4-8, 9', perFile: true,
        help: 'Pages you do not name are left behind, not swept into the last file. Each run of consecutive pages becomes one file.',
        showWhen: { key: 'mode', equals: 'ranges' },
      },
    ],
  },

  organize: {
    input: ['pdf'], output: 'pdf',
    defaults: [
      {
        key: 'action', label: 'What to do', type: 'select', default: 'rotate',
        options: [
          { value: 'rotate', label: 'Rotate every page' },
          { value: 'reverse', label: 'Reverse the page order' },
          { value: 'keep-even', label: 'Keep only even pages' },
          { value: 'keep-odd', label: 'Keep only odd pages' },
          { value: 'order', label: 'An explicit page order' },
          { value: 'keep-ranges', label: 'Keep only these ranges' },
        ],
      },
      {
        key: 'degrees', label: 'Rotate by', type: 'select', default: '90', perFile: false,
        showWhen: { key: 'action', equals: 'rotate' },
        options: [
          { value: '90', label: '90° right' },
          { value: '180', label: '180° upside down' },
          { value: '270', label: '90° left' },
        ],
      },
      {
        key: 'order', label: 'Page order', type: 'text', placeholder: '3, 1, 2', perFile: true,
        help: 'Page numbers in the order you want them. Anything you leave out is dropped.',
        showWhen: { key: 'action', equals: 'order' },
      },
      {
        key: 'ranges', label: 'Keep these ranges', type: 'text', placeholder: '1-2, 5', perFile: true,
        showWhen: { key: 'action', equals: 'keep-ranges' },
      },
    ],
  },

  crop: {
    input: ['pdf'], output: 'pdf', once: true, editor: 'rectCropper',
    defaults: [
      {
        key: 'marginPercent', label: 'Trim margin on each side', type: 'number',
        default: 5, min: 0, max: 45, step: 1, perFile: true,
        help: 'Percent of the page. Cropping only hides content — the removed area stays in the file.',
      },
      {
        key: 'perSide', label: 'Trim each side differently', type: 'toggle', default: false, perFile: false,
      },
      { key: 'top', label: 'Top %', type: 'number', default: 5, min: 0, max: 45, perFile: true, showWhen: { key: 'perSide', equals: 'true' } },
      { key: 'bottom', label: 'Bottom %', type: 'number', default: 5, min: 0, max: 45, perFile: true, showWhen: { key: 'perSide', equals: 'true' } },
      { key: 'left', label: 'Left %', type: 'number', default: 5, min: 0, max: 45, perFile: true, showWhen: { key: 'perSide', equals: 'true' } },
      { key: 'right', label: 'Right %', type: 'number', default: 5, min: 0, max: 45, perFile: true, showWhen: { key: 'perSide', equals: 'true' } },
    ],
  },

  compress: {
    input: ['pdf'], output: 'pdf', once: true, editor: 'levelMeter', setsFlag: 'compressed',
    defaults: [
      {
        key: 'level', label: 'Compression level', type: 'select', default: 'recommended',
        options: [
          { value: 'lossless', label: 'Lossless — structure only, no quality change' },
          { value: 'recommended', label: 'Recommended — usually invisible' },
          { value: 'strong', label: 'Strong — smaller, images soften' },
          { value: 'extreme', label: 'Extreme — smallest, best for email' },
        ],
        help: 'Set per file if a big scanned report needs a gentler level than a text-only page.',
      },
      {
        key: 'targetKb', label: 'Try to get under (KB)', type: 'number', default: 0, min: 0, max: 200000,
        help: 'Leave at 0 to use the level alone. A target picks the level that gets closest without going under it.',
      },
    ],
  },

  ocr: {
    input: ['pdf'], output: 'pdf',
    defaults: [
      {
        key: 'language', label: 'Language', type: 'select', default: 'eng',
        options: [
          { value: 'eng', label: 'English' },
          { value: 'hin', label: 'Hindi' },
          { value: 'spa', label: 'Spanish' },
          { value: 'fra', label: 'French' },
          { value: 'deu', label: 'German' },
          { value: 'ara', label: 'Arabic' },
          { value: 'chi_sim', label: 'Chinese (simplified)' },
        ],
        help: 'Text recognition is slow on a large file, but it runs entirely on your device.',
      },
    ],
  },

  stamps: {
    input: ['pdf'], output: 'pdf',
    defaults: [
      {
        key: 'mode', label: 'Add', type: 'select', default: 'watermark',
        options: [
          { value: 'watermark', label: 'A watermark' },
          { value: 'numbers', label: 'Page numbers' },
        ],
      },
      {
        key: 'text', label: 'Watermark text', type: 'text', default: 'CONFIDENTIAL', required: true,
        showWhen: { key: 'mode', equals: 'watermark' },
      },
      { key: 'size', label: 'Text size', type: 'number', default: 48, min: 8, max: 200, step: 2,
        showWhen: { key: 'mode', equals: 'watermark' } },
      {
        key: 'opacity', label: 'Opacity', type: 'number', default: 0.18, min: 0.02, max: 1, step: 0.02,
        showWhen: { key: 'mode', equals: 'watermark' },
        help: '0.18 is readable without hiding the page underneath. 1.0 hides it completely.',
      },
      {
        key: 'position', label: 'Across the page', type: 'select', default: 'diagonal', perFile: false,
        showWhen: { key: 'mode', equals: 'watermark' },
        options: [
          { value: 'diagonal', label: 'Diagonal' },
          { value: 'center', label: 'Straight across the middle' },
        ],
      },
    ],
  },

  edit: { input: ['pdf'], output: 'pdf' },

  sign: {
    input: ['pdf'], output: 'pdf',
    defaults: [
      {
        key: 'signatureText', label: 'Signature text', type: 'text', required: true,
        placeholder: 'Jane Doe',
        help: 'Typed in a script face. For a drawn signature, use the Sign tool instead.',
      },
      { key: 'page', label: 'Page number', type: 'number', default: 1, min: 1, max: 100000 },
      {
        key: 'y', label: 'Place it near the', type: 'select', default: '0.8', perFile: false,
        options: [
          { value: '0.2', label: 'Top of the page' },
          { value: '0.5', label: 'Middle' },
          { value: '0.8', label: 'Bottom' },
        ],
      },
      { key: 'x', label: 'Across the page', type: 'number', default: 0.5, min: 0.05, max: 0.95, step: 0.05 },
    ],
  },

  forms: { input: ['pdf'], output: 'pdf', once: true, defaults: [] },

  export: { input: ['pdf'], output: 'archive', defaults: [] },

  metadata: {
    input: ['pdf'], output: 'pdf',
    defaults: [
      { key: 'clear', label: 'Remove all document properties', type: 'toggle', default: false, perFile: true },
      // No default on purpose: an untouched field means "leave what is there".
      // With a default of '' every document in the batch would silently lose
      // its title the moment this stage was added and never opened.
      { key: 'title', label: 'Title', type: 'text', perFile: true,
        showWhen: { key: 'clear', equals: 'false' },
        help: 'Leave blank to keep the existing title. Use the toggle above to remove everything.' },
      { key: 'author', label: 'Author', type: 'text', perFile: true,
        showWhen: { key: 'clear', equals: 'false' },
        help: 'Leave blank to keep the existing author.' },
    ],
  },

  rename: {
    input: ['pdf'], output: 'pdf',
    defaults: [
      {
        key: 'mode', label: 'Name them by', type: 'select', default: 'template',
        options: [
          { value: 'template', label: 'A rule' },
          { value: 'manual', label: 'Each name, typed by me' },
          { value: 'keep', label: 'Leave the names alone' },
        ],
      },
      {
        key: 'template', label: 'Rule', type: 'text', default: '{origin}_{index:3}', required: true,
        placeholder: '{origin}_{index:3}', perFile: false,
        showWhen: { key: 'mode', equals: 'template' },
        help: 'Tap the tokens below to insert them. Set a single file’s name in the stage to override the rule.',
      },
      {
        key: 'ext', label: 'Keep the extension', type: 'select', default: 'keep', perFile: false,
        showWhen: { key: 'mode', equals: 'template' },
        options: [
          { value: 'keep', label: 'Keep the current extension' },
          { value: 'pdf', label: 'Always .pdf' },
          { value: 'none', label: 'No extension' },
        ],
      },
    ],
  },

  convert: {
    input: ['pdf'], output: 'word',
    defaults: [
      {
        key: 'target', label: 'Convert to', type: 'select', default: 'pdf_to_word',
        options: [
          { value: 'pdf_to_word', label: 'Word document' },
          { value: 'pdf_to_excel', label: 'Excel spreadsheet' },
          { value: 'pdf_to_ppt', label: 'PowerPoint deck' },
          { value: 'pdf_to_jpg', label: 'Images (one per page)' },
          { value: 'pdf_to_html', label: 'Web page' },
          { value: 'pdf_to_text', label: 'Plain text' },
        ],
        help: 'This is the last step of a flow — nothing can read the result.',
      },
    ],
  },

  protect: {
    input: ['pdf'], output: 'locked-pdf', once: true,
    defaults: [
      { key: 'password', label: 'Password', type: 'password', required: true, perFile: false,
        minLength: 8,
        help: 'One password for the batch, at least 8 characters. A single file can be given its own in the stage.' },
      { key: 'allowPrinting', label: 'Allow printing', type: 'toggle', default: true, perFile: false },
      { key: 'allowCopying', label: 'Allow copying text', type: 'toggle', default: true, perFile: false },
    ],
  },
}

/** Conversion targets → the artifact kind they produce. */
const CONVERT_TARGETS: Record<string, ArtifactKind> = {
  pdf_to_word: 'word', word: 'word', docx: 'word',
  pdf_to_excel: 'excel', excel: 'excel', xlsx: 'excel',
  pdf_to_ppt: 'presentation', ppt: 'presentation', pptx: 'presentation',
  pdf_to_jpg: 'image', jpg: 'image', jpeg: 'image', png: 'image', image: 'image',
  pdf_to_html: 'html', html: 'html',
  pdf_to_text: 'text', text: 'text', txt: 'text',
}

export function signatureOf(op: OpId): Signature {
  return SIGNATURES[op] ?? { input: ['pdf'], output: 'pdf' }
}

/** What a step leaves behind. Conversion depends on the chosen format. */
export function outputOf(op: OpId, params?: ResolvedParams): ArtifactKind {
  if (op === 'convert') {
    const target = typeof params?.target === 'string' ? params.target.toLowerCase() : 'pdf_to_word'
    return CONVERT_TARGETS[target] ?? 'word'
  }
  return signatureOf(op).output
}

/** True when the step needs every file at once rather than one at a time. */
export function isBatchOp(op: OpId): boolean {
  const arity = signatureOf(op).arity
  return arity === 'all' || arity === 'filter'
}

/**
 * True when the step has to see the whole batch in one go.
 *
 * The runner processes a stage one item at a time so that a failure lands on a
 * file rather than on the stage. That is wrong for four operations, and the
 * reason is different in each case:
 *
 * - Merge would produce N copies of a one-page document instead of one document
 *   containing every page.
 * - Rename has to see every name to deduplicate them.
 * - Export zips the set; zipping one file at a time gives N archives.
 * - Sort only makes sense over the whole set.
 *
 * These run once per stage, and their outcome is reported on every row — which
 * is honest: a merge either happened or it did not.
 */
export function needsWholeSet(op: OpId): boolean {
  return arityOf(op) === 'all' || op === 'rename' || op === 'export'
}

/** True when one file becomes several. */
export function isFanOutOp(op: OpId): boolean {
  return signatureOf(op).arity === 'spread'
}

export function arityOf(op: OpId): Arity {
  return signatureOf(op).arity ?? 'each'
}

/** Only a plain, unencrypted PDF can be fed into another operation. */
export function isOpen(artifact: ArtifactKind): boolean {
  return artifact === 'pdf'
}

/**
 * What the first step of a flow receives.
 *
 * A flow that starts by capturing pages takes no files at all — the documents
 * do not exist until someone photographs them. Anything else starts from the
 * workspace, encrypted if any of those files is locked.
 */
export function startArtifactFor(
  stages: StageConfig[],
  inputs: { encrypted?: boolean }[] = []
): ArtifactKind {
  if (stages[0]?.op === 'scan') return 'capture'
  return inputs.some((f) => f.encrypted) ? 'locked-pdf' : 'pdf'
}

/**
 * The Scan step's settings, in the shape the batch scanner reads.
 *
 * Extracted so the handover is one tested function rather than three field reads
 * in a click handler. The scanner's own defaults are the fallback, so a flow
 * that set nothing behaves exactly as it did before.
 */
export interface ScanDefaults {
  targetKb: number
  filter: string
  nameTemplate: string
}

export function scanDefaultsFor(stage: StageConfig): ScanDefaults {
  const target = Number(stage.defaults.targetKb)
  const template = typeof stage.defaults.nameTemplate === 'string' ? stage.defaults.nameTemplate.trim() : ''
  return {
    // A blank or nonsense size falls back rather than producing an impossible
    // target that every page then fails to meet.
    targetKb: Number.isFinite(target) && target >= 20 ? target : 240,
    filter: typeof stage.defaults.filter === 'string' ? stage.defaults.filter : 'color',
    nameTemplate: template || 'Document_{index}',
  }
}

/**
 * True when the flow produces its own files and needs nothing loaded first.
 *
 * Used to stop the builder and the runner refusing a perfectly valid
 * "capture, then compress, then rename" flow for the want of an upload.
 */
export function needsNoInput(stages: StageConfig[]): boolean {
  return stages[0]?.op === 'scan'
}

/**
 * The artifact kind at the end of the chain built so far.
 *
 * `stages` rather than a bare op list, because a Convert's output depends on the
 * target the user actually picked.
 */
export function currentArtifact(stages: StageConfig[], start: ArtifactKind = 'pdf'): ArtifactKind {
  let artifact = start
  for (const stage of stages) {
    artifact = outputOf(stage.op, resolveParams(stage, null))
  }
  return artifact
}

/* ── Parameters ──────────────────────────────────────────────────────── */

export function paramsFor(op: OpId): ParamSpec[] {
  return signatureOf(op).defaults ?? []
}

/** A fresh parameter set, pre-filled with each field's default. */
export function defaultParams(op: OpId): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const spec of paramsFor(op)) {
    if (!(spec.key in out)) out[spec.key] = spec.default
  }
  return out
}

/**
 * The settings in force for one item: the batch defaults, with that item's own
 * choices layered on top.
 *
 * This one function is the difference between a flow that applies one setting to
 * everything and a flow where the user can open each file and decide. Every
 * operation calls it, so per-file control is not something each step has to
 * remember to implement.
 */
export function resolveParams(stage: StageConfig, itemId: string | null): ResolvedParams {
  const override = itemId ? stage.overrides[itemId] : undefined
  return override ? { ...stage.defaults, ...override } : { ...stage.defaults }
}

/** Whether an op's settings can be varied per file at all. */
export function supportsPerFile(op: OpId): boolean {
  const arity = arityOf(op)
  return arity === 'each' || arity === 'spread'
}

/** The specs that make sense to vary per file. */
export function perFileParams(op: OpId): ParamSpec[] {
  return paramsFor(op).filter((spec) => spec.perFile !== false && spec.key !== 'value')
}

/** Whether this item has any settings of its own yet. */
export function hasOverrides(stage: StageConfig): boolean {
  return Object.keys(stage.overrides).length > 0
}

/** How many items differ from the batch defaults. */
export function overrideCount(stage: StageConfig): number {
  return Object.keys(stage.overrides).length
}

/** Drop an item's custom settings — the "back to batch settings" action. */
export function clearOverride(stage: StageConfig, itemId: string): StageConfig {
  const overrides = { ...stage.overrides }
  delete overrides[itemId]
  return { ...stage, overrides }
}

/** Set (or replace) one key for one item. */
export function setOverride(
  stage: StageConfig,
  itemId: string,
  key: string,
  value: unknown
): StageConfig {
  const current = stage.overrides[itemId] ?? {}
  return {
    ...stage,
    overrides: { ...stage.overrides, [itemId]: { ...current, [key]: value } },
  }
}

/** Whether a stage is fully specified and can run. */
export function stageIsReady(stage: StageConfig): boolean {
  return missingParams(stage).length === 0
}

/**
 * What a stage still needs before it can run.
 *
 * A required field is satisfied either by the batch default or by an override on
 * every item that would otherwise fall short — so a flow with a per-file
 * password on all four files is ready, while one with it on two of four is not.
 */
export function missingParams(stage: StageConfig, items?: FlowItem[]): ParamSpec[] {
  const required = paramsFor(stage.op).filter((spec) => spec.required)
  if (required.length === 0) return []

  const candidates: (string | null)[] = items?.length ? items.map((i) => i.id) : [null]

  return required.filter((spec) =>
    candidates.some((itemId) => !isSatisfied(spec, resolveParams(stage, itemId)[spec.key]))
  )
}

/**
 * What a stage cannot answer at all.
 *
 * Distinct from `missingParams`, which asks "can this run right now". For the
 * first stage the answer is knowable, because the items exist. For later stages
 * it is not: a per-file password for stage 4 is keyed by item ids the runner
 * has not minted yet, so demanding one up front would make every flow
 * unsavable. All that can be checked is whether *any* answer path exists — a
 * batch default, or at least one override. If neither exists the step has no
 * answer for the items that do not have an override, and says so.
 */
export function unanswerableParams(stage: StageConfig, perItem: boolean): ParamSpec[] {
  const required = paramsFor(stage.op).filter((spec) => spec.required)
  if (required.length === 0) return []

  return required.filter((spec) => {
    if (isSatisfied(spec, stage.defaults[spec.key])) return false
    if (perItem) return true
    // Later stages can still be answered per file, but only for items that
    // have an override. No override at all means nothing will run.
    return Object.keys(stage.overrides).length === 0
  })
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '')
}

/**
 * Whether a value answers a required field: present, and long enough when the
 * field names a minimum. A 5-character protect password is not a missing
 * password exactly, but treating it as one is what stops the builder offering
 * a run that can only fail on its last step.
 */
function isSatisfied(spec: ParamSpec, value: unknown): boolean {
  if (isBlank(value)) return false
  if (spec.minLength !== undefined && typeof value === 'string' && value.length < spec.minLength) {
    return false
  }
  return true
}

/* ── Stage construction ──────────────────────────────────────────────── */

export function makeStage(op: OpId, params?: Record<string, unknown>): StageConfig {
  return { op, defaults: { ...defaultParams(op), ...(params ?? {}) }, overrides: {} }
}

/** Change the batch-level settings, keeping any per-file choices. */
export function setDefault(stage: StageConfig, key: string, value: unknown): StageConfig {
  return { ...stage, defaults: { ...stage.defaults, [key]: value } }
}

/** Keep only the overrides that belong to items still in the flow. */
export function pruneOverrides(stage: StageConfig, liveIds: Iterable<string>): StageConfig {
  const live = new Set(liveIds)
  const overrides: Record<string, Record<string, unknown>> = {}
  for (const [id, value] of Object.entries(stage.overrides)) {
    if (live.has(id)) overrides[id] = value
  }
  return { ...stage, overrides }
}

/* ── Graph validity ──────────────────────────────────────────────────── */

export interface NextOpOption {
  op: OpId
  /** False when the step could never work here. */
  allowed: boolean
  /** Why it is blocked, in plain language. */
  reason?: string
  /** True for steps that make a natural next move from here. */
  suggested?: boolean
  /** True when the op needs a person and will hand off to its own tool. */
  handoff?: boolean
}

/**
 * Every operation the builder may offer after `stages`, each marked allowed or
 * blocked with a reason.
 *
 * Blocked options are returned rather than hidden on purpose: a user who tries
 * to protect a file and then add a step afterwards should learn *why* rather
 * than watch an option silently disappear.
 */
export function nextOptions(stages: StageConfig[], start: ArtifactKind = 'pdf'): NextOpOption[] {
  const artifact = currentArtifact(stages, start)
  const ops = stages.map((s) => s.op)

  return FLOW_OPS.map((op) => {
    const sig = signatureOf(op)
    const descriptor = getOp(op)

    // An empty chain has consumed nothing, so both the workspace files and
    // "nothing yet" are still on the table. Scan reads only the latter, which
    // makes it an alternative *first* step rather than an ordinary one — and the
    // alternative disappears the moment anything has run, because no operation
    // outputs `capture`.
    if (sig.input.includes('capture')) {
      return stages.length === 0
        ? { op, allowed: true, suggested: false, handoff: !!descriptor.interactive }
        : {
            op,
            allowed: false,
            reason: `${descriptor.label} can only be the first step. It creates the documents, so there is nothing before it to create them from.`,
          }
    }

    if (sig.once && ops.includes(op)) {
      return {
        op,
        allowed: false,
        reason: `${descriptor.label} is already in this flow. Running it twice compounds the change.`,
      }
    }

    if (!sig.input.includes(artifact)) {
      if (artifact === 'locked-pdf') {
        return { op, allowed: false, reason: `${descriptor.label} needs an unlocked PDF, but this step locked the file.` }
      }
      if (artifact === 'pdf' && op === 'unlock') {
        return { op, allowed: false, reason: `Unlock needs a password-protected PDF, and this one is not locked.` }
      }
      return {
        op,
        allowed: false,
        reason: `The flow ends here — this step produced a ${ARTIFACT_LABEL[artifact]}, which no further step can read.`,
      }
    }

    const firstStep = stages.length === 0
    const suggested = firstStep || (op === 'protect' && stages.length > 0)
    return { op, allowed: true, suggested, handoff: !!descriptor.interactive }
  })
}

/** Operations that can legally be appended right now. */
export function allowedNext(stages: StageConfig[], start: ArtifactKind = 'pdf'): OpId[] {
  return nextOptions(stages, start).filter((o) => o.allowed).map((o) => o.op)
}

/** A single problem with a chain, or null when it is sound. */
export interface FlowProblem {
  index: number
  op: OpId
  message: string
}

/**
 * Everything wrong with a chain, in the order the user would hit it.
 *
 * The builder keeps each stage legal as it is added, so this is mostly a safety
 * net for reordering and for a flow restored from storage after the app changed
 * its mind about an operation.
 */
export function validateFlow(stages: StageConfig[], start: ArtifactKind = 'pdf'): FlowProblem[] {
  const problems: FlowProblem[] = []
  if (stages.length === 0) return [{ index: -1, op: 'merge', message: 'A flow needs at least one step.' }]

  let artifact = start
  const used = new Set<OpId>()

  for (const [index, stage] of stages.entries()) {
    const sig = signatureOf(stage.op)
    if (sig.once && used.has(stage.op)) {
      problems.push({ index, op: stage.op, message: `${getOp(stage.op).label} appears twice. Running it twice compounds the change.` })
    }
    if (!sig.input.includes(artifact)) {
      const what = artifact === start ? 'the input' : `the ${ARTIFACT_LABEL[artifact]} from the previous step`
      problems.push({
        index,
        op: stage.op,
        message: `${getOp(stage.op).label} cannot read ${what}.`,
      })
    }
    used.add(stage.op)
    artifact = outputOf(stage.op, resolveParams(stage, null))
  }

  return problems
}

export function chainIsValid(stages: StageConfig[], start: ArtifactKind = 'pdf'): boolean {
  return validateFlow(stages, start).length === 0
}

/**
 * Move a stage to a new position, then say where it actually landed.
 *
 * Returning the real index rather than assuming it matters: dragging an
 * operation into a slot it cannot legally occupy has to put it somewhere
 * sensible and tell the user, not drop it in and fail at run time.
 */
export function relocateStage(
  stages: StageConfig[],
  from: number,
  to: number
): { stages: StageConfig[]; landedAt: number; snapped: boolean } {
  if (from < 0 || from >= stages.length) return { stages, landedAt: from, snapped: false }
  const moved = stages[from]
  const without = stages.filter((_, i) => i !== from)

  // Find the nearest position at or before `to` where the stage is legal.
  const prefix = without.slice(0, Math.max(0, Math.min(to, without.length)))
  const trial = [...prefix, moved, ...without.slice(prefix.length)]
  const problems = validateFlow(trial, artifactBefore(stages, from))

  if (problems.length === 0) {
    return { stages: trial, landedAt: prefix.length, snapped: false }
  }

  // Walk backwards until the chain is sound again.
  for (let cut = prefix.length; cut >= 0; cut -= 1) {
    const attempt = [...without.slice(0, cut), moved, ...without.slice(cut)]
    if (validateFlow(attempt, artifactBefore(stages, from)).length === 0) {
      return { stages: attempt, landedAt: cut, snapped: cut !== prefix.length }
    }
  }
  return { stages, landedAt: from, snapped: true }
}

function artifactBefore(stages: StageConfig[], upTo: number): ArtifactKind {
  let artifact: ArtifactKind = 'pdf'
  for (let i = 0; i < upTo && i < stages.length; i += 1) {
    artifact = outputOf(stages[i].op, resolveParams(stages[i], null))
  }
  return artifact
}

function clamp(n: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, n))
}

/**
 * The nearest position where `op` can legally sit.
 *
 * A drag or a tap is an intent, not a syntax error. Scanning backwards from
 * where it was dropped and landing it at the first position that type-checks
 * is better than refusing the drop and leaving the user to work out why.
 */
export function nearestLegalSlot(
  stages: StageConfig[],
  op: OpId,
  wanted: number,
  start: ArtifactKind
): number {
  const target = clamp(wanted, 0, stages.length)
  for (let at = target; at >= 0; at -= 1) {
    if (legalAt(stages, op, at, start)) return at
  }
  return stages.length
}

function legalAt(stages: StageConfig[], op: OpId, at: number, start: ArtifactKind): boolean {
  const trial: StageConfig[] = [
    ...stages.slice(0, at),
    { op, defaults: defaultParams(op), overrides: {} },
    ...stages.slice(at),
  ]
  return validateFlow(trial, start).length === 0
}

/* ── Reading numbers and strings out of loose params ─────────────────── */

export function num(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : parseFloat(String(value ?? ''))
  return Number.isFinite(parsed) ? parsed : fallback
}

export function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

export function bool(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  return fallback
}

/**
 * Parse "1-3, 4, 9" into the page numbers it names, clamped to a real document.
 *
 * Anything unparseable is skipped rather than throwing, so one typo in a range
 * cannot discard the whole stage.
 */
export function parseRanges(input: string, pageCount: number): number[] {
  const pages = new Set<number>()
  for (const chunk of input.split(',')) {
    const token = chunk.trim()
    if (!token) continue
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(token)
    if (range) {
      const from = parseInt(range[1], 10)
      const to = parseInt(range[2], 10)
      const [lo, hi] = from <= to ? [from, to] : [to, from]
      for (let p = lo; p <= hi && pages.size < pageCount * 4; p += 1) {
        if (p >= 1 && p <= pageCount) pages.add(p)
      }
      continue
    }
    const single = parseInt(token, 10)
    if (Number.isFinite(single) && single >= 1 && single <= pageCount) pages.add(single)
  }
  return [...pages].sort((a, b) => a - b)
}

/**
 * Parse "1-3, 4-8, 9" into the groups of pages it names.
 *
 * Each comma-separated chunk is one output file, which is what the placeholder
 * "1-3, 4-8, 9" implies. Adjacent chunks stay separate even when they touch, so
 * "1-3, 4-6" really does give two files — collapsing them would quietly
 * surprise anyone splitting a document into sections.
 */
export function parseRangeGroups(input: string, pageCount: number): number[][] {
  const groups: number[][] = []
  for (const chunk of input.split(',')) {
    const token = chunk.trim()
    if (!token) continue
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(token)
    if (range) {
      const from = parseInt(range[1], 10)
      const to = parseInt(range[2], 10)
      const [lo, hi] = from <= to ? [from, to] : [to, from]
      const pages: number[] = []
      for (let p = lo; p <= hi && pages.length < pageCount * 4; p += 1) {
        if (p >= 1 && p <= pageCount) pages.push(p)
      }
      if (pages.length) groups.push(pages)
      continue
    }
    const single = parseInt(token, 10)
    if (Number.isFinite(single) && single >= 1 && single <= pageCount) groups.push([single])
  }
  return groups
}

/**
 * Read an explicit page *order* — "3, 1, 2" — preserving the sequence.
 *
 * `parseRanges` sorts, which is right for "which pages" and wrong for "in what
 * order": sorting an explicit order would silently turn every reorder into a
 * no-op, so the Organize step would appear to do nothing. Duplicates are
 * dropped, because a page listed twice is a typo rather than an instruction to
 * duplicate content.
 */
export function parsePageOrder(input: string, pageCount: number): number[] {
  const seen = new Set<number>()
  const order: number[] = []
  for (const token of input.split(/[,\s]+/)) {
    if (!token) continue
    const page = parseInt(token, 10)
    if (!Number.isFinite(page) || page < 1 || page > pageCount) continue
    if (seen.has(page)) continue
    seen.add(page)
    order.push(page)
  }
  return order
}

/** Turn page groups into the cut points `splitPdf` wants (pages it cuts *after*). */
export function groupBoundsToPoints(groups: number[][]): number[] {
  const points: number[] = []
  for (let i = 0; i < groups.length - 1; i += 1) points.push(groups[i][groups[i].length - 1])
  return points
}
