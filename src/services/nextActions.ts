import type { ProcessedOutput, ToolId } from '../types'
import { getOp, type OpId } from './operations'
import { nextOptions, type ArtifactKind, type NextOpOption } from './flowGraph'
import { CONTINUE_SUGGESTIONS } from './outputToFile'

/**
 * What you can do with the file you have just produced.
 *
 * This replaces a hard-coded list of two or three follow-ups per tool, which
 * had three problems: it only existed for some tools, it suggested the same
 * things regardless of what the output actually was, and it had nothing to say
 * about the cases where nothing sensible follows.
 *
 * The options are *derived*, not chosen. The output's MIME type says what kind of
 * artifact it is; `flowGraph.nextOptions` already knows which operations can read
 * which kinds and can say why the rest cannot; ranking is a judgement call and
 * lives here, where it can be read and tested.
 */

/** MIME type → the artifact kind the flow graph reasons about. */
const TYPE_TO_ARTIFACT: Record<string, ArtifactKind> = {
  'application/pdf': 'pdf',
  'application/zip': 'archive',
  'text/plain': 'text',
  'text/html': 'html',
  'image/jpeg': 'image',
  'image/jpg': 'image',
  'image/png': 'image',
  'application/msword': 'word',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'word',
  'application/vnd.ms-excel': 'excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'excel',
  'application/vnd.ms-powerpoint': 'presentation',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'presentation',
}

/**
 * What the user just produced, as far as anything downstream can tell.
 *
 * A single result decides for the whole set: offering "Unlock" because one of
 * twelve files is locked, when the other eleven are not, would send the user to
 * a tool that throws on the ones that were fine.
 */
export function artifactFor(outputs: ProcessedOutput[], encrypted = false): ArtifactKind {
  if (outputs.length === 0) return 'pdf'
  if (encrypted) return 'locked-pdf'
  return TYPE_TO_ARTIFACT[outputs[0].type ?? 'application/pdf'] ?? 'pdf'
}

/**
 * Operations that can read a non-PDF artifact.
 *
 * The flow graph models every operation as reading a PDF, because that is what
 * flows are for. It therefore says a Word document has no next step, which is
 * true of the graph and false of the app: the Convert tool really does read
 * DOCX, XLSX, PPTX and images. Listing only the conversions that exist, rather
 * than trusting the graph to be right about a case it was never asked about.
 */
const NON_PDF_INPUTS: Partial<Record<ArtifactKind, { op: OpId; target: string; label: string }[]>> = {
  word: [{ op: 'convert', target: 'word_to_pdf', label: 'Back to PDF' }],
  excel: [{ op: 'convert', target: 'excel_to_pdf', label: 'Back to PDF' }],
  presentation: [{ op: 'convert', target: 'ppt_to_pdf', label: 'Back to PDF' }],
  image: [{ op: 'convert', target: 'jpg_to_pdf', label: 'Back to PDF' }],
}

/**
 * Generic usefulness, best first, for a plain PDF.
 *
 * This is the fallback ordering: what people reach for after an arbitrary PDF
 * operation. It is a judgement call, so it is stated plainly in one list rather
 * than smeared through the component — and the source tool's own follow-ups
 * then get boosted above it, because knowing someone just merged four invoices
 * is better evidence than knowing the output is a PDF.
 */
const RANK_PDF: OpId[] = [
  'compress', 'merge', 'split', 'organize', 'stamps', 'protect',
  'convert', 'crop', 'metadata', 'forms', 'repair',
  'select', 'sort', 'rename', 'export',
  'edit', 'ocr', 'unlock',
]

const RANK_LOCKED: OpId[] = ['unlock', 'export']
const RANK_DEAD_END: OpId[] = ['export']

function rankFor(artifact: ArtifactKind): OpId[] {
  if (artifact === 'locked-pdf') return RANK_LOCKED
  if (artifact === 'pdf') return RANK_PDF
  if (artifact === 'archive') return []
  return RANK_DEAD_END
}

export interface NextAction {
  op: OpId
  /** The tool to open, or null for an action that needs no tool. */
  tool: ToolId | null
  label: string
  /** What this does, and when it is the right reach. Shown on hover. */
  why: string
  /** True when it is one of the three shown next to the download button. */
  suggested: boolean
  /** True when applying one setting to every output is meaningful. */
  batch: boolean
  /** True when the operation needs a person and will open its own tool. */
  interactive: boolean
}

/**
 * Operations where applying one setting to a whole batch of outputs means what
 * the user would expect.
 *
 * Split and Organize are excluded deliberately: "split these twelve files into
 * sections" is not one decision, and offering it would produce twelve wrong
 * files rather than an error.
 */
const BATCH_OPS: OpId[] = [
  'compress', 'protect', 'stamps', 'metadata', 'crop', 'merge',
  'convert', 'repair', 'forms', 'select', 'sort', 'rename', 'export',
]

/**
 * How many sit next to the download as buttons.
 *
 * Three: enough that the common next moves are one click away, few enough that
 * the row still reads as a suggestion rather than a menu.
 */
const SUGGESTED_COUNT = 3

/** Why each operation is worth reaching for, in the user's words. */
const WHY: Partial<Record<OpId, string>> = {
  compress: 'Make it small enough to email or upload.',
  merge: 'Put these into one document.',
  split: 'Break it into separate documents.',
  organize: 'Reorder, rotate or drop pages.',
  crop: 'Trim the margins.',
  stamps: 'Add a watermark or page numbers.',
  protect: 'Lock it with a password.',
  convert: 'Turn it into another format.',
  repair: 'Rebuild a damaged file.',
  metadata: 'Check or clear its properties.',
  forms: 'Bake the form fields into the page.',
  edit: 'Add text, shapes or drawings.',
  ocr: 'Make scanned pages searchable.',
  unlock: 'Remove the password so other tools can read it.',
  select: 'Keep only some of them.',
  sort: 'Put them in order.',
  rename: 'Name them by a rule.',
  export: 'Package everything into one zip.',
}

/**
 * Every follow-up that makes sense for these outputs, ranked.
 *
 * `sourceTool` is the tool that produced them. It is used for two things: to
 * boost the follow-ups that tool already recommends, and to say "Back to PDF"
 * rather than a bare "Convert" when the output is a Word document.
 */
export function nextActionsFor(
  outputs: ProcessedOutput[],
  sourceTool?: ToolId,
  encrypted = false
): NextAction[] {
  if (outputs.length === 0) return []
  const artifact = artifactFor(outputs, encrypted)
  const rank = rankFor(artifact)
  const reverse = NON_PDF_INPUTS[artifact] ?? []

  // The graph knows what can read a PDF and can say why the rest cannot. Asking
  // it rather than keeping a second list is what keeps this honest when an
  // operation is added or its input changes.
  const options: NextOpOption[] = nextOptions([], artifact)
  const allowed = new Map(options.filter((o) => o.allowed).map((o) => [o.op, o]))

  // A boost from what the source tool already recommends, so "compress every
  // part" outranks the generic order after a split.
  const boost = new Map<OpId, number>()
  ;(sourceTool ? CONTINUE_SUGGESTIONS[sourceTool] ?? [] : []).forEach((s, i) => {
    const op = TOOL_TO_OP[s.tool]
    if (op) boost.set(op, i)
  })

  const actions: NextAction[] = []

  for (const op of rank) {
    const entry = allowed.get(op)
    // An op with no tool has nowhere to send the user. Rename, Select and Sort
    // live in the flow builder only, so they are not offered here.
    if (!entry || !getOp(op).toolId) continue
    const action = makeAction(op, getOp(op).toolId as ToolId, outputs.length, boost.get(op))
    // More than one output and an operation that cannot sensibly be applied to
    // all of them: not offered at all, rather than offered and quietly wrong.
    if (action) actions.push(action)
  }

  for (const r of reverse) {
    const action = makeAction(
      r.op,
      getOp(r.op).toolId as ToolId,
      outputs.length,
      -1,
      r.label,
      'Turn it back into a PDF so the rest of the tools can read it.'
    )
    if (action) actions.push(action)
  }

  actions.sort((a, b) => {
    const ba = boost.get(a.op) ?? 99
    const bb = boost.get(b.op) ?? 99
    if (ba !== bb) return ba - bb
    return rank.indexOf(a.op) - rank.indexOf(b.op)
  })

  return actions.map((a, i) => ({ ...a, suggested: i < SUGGESTED_COUNT }))
}

/** Null when the operation cannot sensibly be applied to this many outputs. */
function makeAction(
  op: OpId,
  tool: ToolId,
  count: number,
  boost: number | undefined,
  label?: string,
  why?: string
): NextAction | null {
  const batch = BATCH_OPS.includes(op)
  if (count > 1 && !batch) return null
  const descriptor = getOp(op)
  const verb = count > 1 ? ` all ${count} files` : ' it'
  return {
    op,
    tool,
    label: label ?? `${descriptor.label}${verb}`,
    why: why ?? WHY[op] ?? descriptor.summary,
    suggested: false,
    batch,
    interactive: !!descriptor.interactive,
  }
}

/** Tool id → operation id, for reading the existing suggestion tables. */
const TOOL_TO_OP: Partial<Record<string, OpId>> = {
  merge: 'merge',
  split: 'split',
  organize: 'organize',
  crop: 'crop',
  compress: 'compress',
  stamps: 'stamps',
  edit: 'edit',
  security: 'protect',
  forms: 'forms',
  convert: 'convert',
  repair: 'repair',
  meta: 'metadata',
  scan: 'ocr',
  batchScan: 'scan',
}

/**
 * What to say when there is little or nothing to offer.
 *
 * A row that says nothing is worse than no row, and an empty dropdown is the
 * same as no dropdown — so the two limited cases are named rather than left for
 * the user to discover. Both are honest dead ends, not bugs: nothing in the app
 * reads a plain text file, and a zip is already the finished shape.
 */
export function limitedNote(artifact: ArtifactKind, actionCount: number): string | null {
  if (artifact === 'locked-pdf') return 'Everything else needs an unlocked file, so unlocking is the only way on.'
  if (actionCount > 1) return null
  if (artifact === 'archive') return 'This is already a zip. There is nothing left to run on it.'
  if (artifact === 'text') return 'Nothing here reads a text file, so this is the last step.'
  if (artifact === 'html') return 'Nothing here reads a web page, so this is the last step.'
  return null
}
