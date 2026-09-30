import type { PdfFile, ToolId } from '../types'
import type { OpId } from './operations'

/**
 * The thing that travels down a flow.
 *
 * Before this existed the engine passed `PdfFile` in and got `ProcessedOutput`
 * out, then converted each result back into a fresh `PdfFile` before the next
 * stage — throwing away identity, re-reading the bytes to recover a page count,
 * and losing the ability to say "these three files came from that one". A
 * `FlowItem` survives every stage, so lineage is carried rather than
 * reconstructed.
 */
export interface FlowItem {
  /** Stable for the life of the run. Split children get their own new ids. */
  id: string
  /** The uploaded file this descends from. Survives every split. */
  originId: string
  /**
   * The filename it was uploaded under, kept separately from `name`.
   *
   * A rename or a split changes `name`, so `{origin}` in a naming rule would
   * otherwise read `report_pages_1-2` instead of `report`. Capturing the
   * original at the door is the only way the token means what it says.
   */
  originName: string
  /**
   * What was consumed to produce this item: one parent for a rewrite, several
   * for a fan-in. Empty for the items the user uploaded.
   */
  parentIds: string[]
  /** Every item upstream of this one, however many steps back. */
  ancestors: string[]
  /** How many splits deep. 0 = as uploaded. */
  depth: number
  /** Current filename. A rename stage mutates this without touching bytes. */
  name: string
  /** The document. Empty when `spilled` is true — see `bytes` below. */
  bytes: Uint8Array
  /**
   * Page count read from the real bytes at the moment the item was created.
   *
   * `PdfFile.pages` was a cache that every rewrite invalidated, so any stage
   * that trusted it split in the wrong place. This is never stale: an operation
   * that changes the page count must return a new item carrying the new count.
   */
  pages: number
  /** MIME type, so a conversion result is not mistaken for a PDF. */
  type: string
  encrypted: boolean
  /**
   * Set by a stage that consumed something irreversible, e.g. `{ compressed: true }`.
   * The graph reads these to refuse a lossy step from running twice.
   */
  flags: Record<string, boolean>
  /**
   * Non-fatal notes worth showing. A stage that could not do anything to a file
   * says so here rather than dropping the file or failing the batch silently.
   */
  warnings?: string[]
  /**
   * True when `bytes` has been written out of memory and `bytes` is empty. The
   * runner rehydrates lazily; an operation must call `loadBytes` rather than
   * read `bytes` directly when a spill sink is in play.
   */
  spilled?: boolean
}

/**
 * One stage of a flow: an operation, the settings that apply to every item,
 * and the settings that apply to specific items.
 *
 * The two-layer shape is the whole point of the rewrite. A single `params`
 * record per stage cannot express "compress these 40 files, but this one at
 * strong and that one at lossless" — which is the request that made the old
 * builder unusable. `defaults` is the batch setting; `overrides` is the user
 * having opened the batch and decided, individually, for each file.
 */
export interface StageConfig {
  op: OpId
  /** Applies to any item without an entry in `overrides`. */
  defaults: Record<string, unknown>
  /** Per-item settings, keyed by `FlowItem.id`. Absent key ⇒ use `defaults`. */
  overrides: Record<string, Record<string, unknown>>
}

/** A stage's settings for one specific item: defaults merged under overrides. */
export type ResolvedParams = Record<string, unknown>

/** How a stage consumes the items it is given. */
export type Arity =
  /** One item in, one item out. The default for almost everything. */
  | 'each'
  /** The whole set in, one item out. Merge only — per-file would be N copies. */
  | 'all'
  /** One item in, several out. Split only — the parts *are* the result. */
  | 'spread'
  /** The whole set in, a subset out. `select`/`filter`. */
  | 'filter'

/**
 * A rich editor an operation can supply when a plain form is not enough.
 *
 * Split is the motivating case: page ranges per file is a request about a
 * document's actual pages, and typing "3, 7-9" cannot show the user which page
 * is page 7. Naming the editor here — rather than letting each view reach into
 * the runner — keeps the builder in charge of where a decision gets made.
 */
export type EditorKind =
  /** Page-grid range picker, driven by real rendered pages. */
  | 'pagePicker'
  /** Slider with a live before/after size read-out. */
  | 'levelMeter'
  /** Free-text name per row. */
  | 'nameField'
  /** Rectangles on a rendered page. */
  | 'rectCropper'

/* ── Run state ────────────────────────────────────────────────────────── */

/**
 * Per-item status. This is per *item*, not per stage.
 *
 * The previous runner tracked stage-level status, so one failing PDF marked the
 * whole stage failed and the other thirty-nine results were thrown away. The
 * unit of failure has to be the file.
 */
export type ItemStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'failed'
  | 'needs-you'
  | 'skipped'
  | 'cancelled'

export interface RunItem {
  /** Which item this row describes: the input to the stage, or the output. */
  id: string
  name: string
  status: ItemStatus
  progress: number
  error?: string
  /** Tool to open when `status === 'needs-you'`. */
  handoffTool?: ToolId
  /** Non-fatal notes worth showing (e.g. "could not get smaller than the original"). */
  warnings?: string[]
  /** Byte size going in and coming out, for honest reporting. */
  sizeIn?: number
  sizeOut?: number
}

/** The state of one stage's run across every item. */
export interface StageRun {
  index: number
  op: OpId
  status: 'pending' | 'running' | 'done' | 'failed' | 'cancelled'
  items: RunItem[]
  /** 0..1 across the whole stage, weighted by item size so one huge file does
   *  not make the bar jump backwards. */
  progress: number
  startedAt?: number
  finishedAt?: number
}

export interface RunSummary {
  total: number
  done: number
  failed: number
  needsYou: number
  cancelled: number
  bytesIn: number
  bytesOut: number
  durationMs: number
}

/** Callbacks a caller supplies so a run can be rendered as it happens. */
export interface RunHooks {
  onStageStart?: (run: StageRun) => void
  onItem?: (stageIndex: number, item: RunItem) => void
  onStageEnd?: (run: StageRun) => void
  onItemList?: (stageIndex: number, items: RunItem[]) => void
  onDone?: (summary: RunSummary, items: FlowItem[]) => void
  /** Called for every item that spills, so bytes can be written out. */
  onSpill?: (item: FlowItem) => Promise<void> | void
  /** Rehydrate a spilled item. Returns the bytes. */
  onUnspill?: (item: FlowItem) => Promise<Uint8Array>
}

/** Knobs the caller sets on a run. */
export interface RunOptions {
  /**
   * How many items to process at once.
   *
   * Default 2: pdf-lib is CPU-bound and synchronous inside its hot loops, so
   * more workers do not make it faster — they just make several files progress
   * at a tenth of the rate each. One is available for very large batches on
   * phones, where the interleaving at least keeps the progress bar honest.
   */
  concurrency?: number
  /** Hand progress through a custom sink instead of throwing it away. */
  hooks?: RunHooks
  signal?: AbortSignal
  /**
   * Write each item's bytes out after every stage and drop them from memory.
   * Needs `hooks.onSpill` and `hooks.onUnspill` to do anything.
   */
  spill?: boolean
  /**
   * Stop the run at the first failing item instead of carrying on with the
   * rest. Off by default: 39 good results beat 1 error message.
   */
  failFast?: boolean
}

/* ── Conversions ──────────────────────────────────────────────────────── */

/**
 * Rehydrate a spilled item's bytes, or return the bytes it already holds.
 *
 * Every operation funnels through this rather than reading `item.bytes`, so
 * spilling is invisible to the op implementations. Without it, enabling spill
 * would silently hand pdf-lib an empty array.
 */
export async function loadBytes(item: FlowItem, hooks?: RunHooks): Promise<Uint8Array> {
  if (!item.spilled) return item.bytes
  if (!hooks?.onUnspill) throw new Error(`${item.name} was spilled to storage and cannot be read back.`)
  const bytes = await hooks.onUnspill(item)
  return bytes.byteLength > 0 ? bytes : item.bytes
}

/** Adapt a `PdfFile` from the app's workspace into a flow item. */
export async function itemFromPdfFile(file: PdfFile, id?: string): Promise<FlowItem> {
  const raw = file.bytes ?? (await file.file.arrayBuffer())
  const bytes = raw instanceof ArrayBuffer ? new Uint8Array(raw) : new Uint8Array(raw)
  const itemId = id ?? file.id
  return {
    id: itemId,
    originId: file.id,
    originName: file.name,
    parentIds: [],
    ancestors: [],
    depth: 0,
    name: file.name,
    bytes,
    pages: file.pages,
    type: file.file?.type || 'application/pdf',
    encrypted: !!file.encrypted,
    flags: {},
  }
}

export async function itemsFromPdfFiles(files: PdfFile[]): Promise<FlowItem[]> {
  return Promise.all(files.map((f) => itemFromPdfFile(f)))
}

/**
 * Turn raw outputs into flow items, reading each one's real page count.
 *
 * Used when results arrive from somewhere the runner did not produce them — the
 * batch scanner handing its captured documents back, for instance. Those files
 * were never in the workspace, so nothing has counted their pages yet, and a
 * split step downstream would cut in the wrong place if it guessed.
 */
export async function itemsFromOutputs(outputs: ProcessedOutputLike[]): Promise<FlowItem[]> {
  const items: FlowItem[] = []
  for (const [index, output] of outputs.entries()) {
    const bytes = new Uint8Array(output.bytes)
    items.push({
      id: output.id || `scan-${index}`,
      originId: output.id || `scan-${index}`,
      originName: output.name,
      parentIds: [],
      ancestors: [],
      depth: 0,
      name: output.name,
      bytes,
      pages: await countPdfPages(bytes, output.type),
      type: output.type ?? 'application/pdf',
      encrypted: false,
      flags: {},
    })
  }
  return items
}

interface ProcessedOutputLike {
  id?: string
  name: string
  bytes: Uint8Array
  type?: string
}

/** Page count straight from the bytes, or 1 for anything that is not a PDF. */
async function countPdfPages(bytes: Uint8Array, type?: string): Promise<number> {
  if (type && type !== 'application/pdf') return 1
  try {
    const { loadPdfDocument } = await import('./fileHelpers')
    const file = new File([new Uint8Array(bytes)], 'probe.pdf', { type: 'application/pdf' })
    const doc = await loadPdfDocument({ file, name: 'probe.pdf', pages: 1, size: bytes.byteLength, status: 'ready' } as PdfFile)
    return Math.max(1, doc.getPageCount())
  } catch {
    return 1
  }
}

/** Adapt a flow item back into the `PdfFile` shape the app's tools expect. */
export async function pdfFileFromItem(item: FlowItem, bytes?: Uint8Array): Promise<PdfFile> {
  const data = bytes ?? item.bytes
  return {
    id: item.id,
    file: new File([new Uint8Array(data)], item.name, { type: item.type }),
    name: item.name,
    pages: item.pages,
    size: data.byteLength,
    status: 'ready',
    bytes: data,
    encrypted: item.encrypted,
  }
}

/**
 * A short, unique id for a derived item.
 *
 * Deterministic on purpose. A run's items are React keys and are compared by
 * id across a retry, so an id that changed on every render would lose the
 * per-file row the user is watching. Deriving it from the parent's id keeps the
 * lineage visible in the key, and a counter keeps siblings distinct even when a
 * stage produces several from one input.
 */
let itemCounter = 0
export function nextItemId(seed: string): string {
  itemCounter += 1
  return `${seed}~${itemCounter.toString(36)}`
}
