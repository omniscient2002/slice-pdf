import type { ToolId } from '../types'
import { getOp, type OpId } from './operations'
import type {
  FlowItem, RunHooks, RunItem, RunOptions, RunSummary, StageConfig, StageRun,
} from './flowTypes'
import { needsNoInput, needsWholeSet, startArtifactFor, unanswerableParams, validateFlow } from './flowGraph'
import { executeStage, isAborted, type FlowServices, type OpCtx } from './flowExecutor'
import { dedupeItemNames } from './naming'

/**
 * Runs a flow over a batch, one file at a time, without letting one bad file
 * take the others down.
 *
 * The previous runner tracked status per *stage*: one failing PDF marked the
 * whole stage failed and the other thirty-nine results were discarded. For a
 * bulk tool that is the wrong unit — a batch of forty invoices where one is
 * corrupt should yield thirty-nine finished files and one clear error. So the
 * state machine here is per item, and a stage is just the loop around it.
 */

export interface FlowRun {
  stages: StageConfig[]
  /** Items handed to each stage, by stage index. Kept for retry. */
  stageInputs: FlowItem[][]
  /** Per-stage record, for the UI and for the summary. */
  history: StageRun[]
  stageIndex: number
  running: boolean
  cancelled: boolean
  /**
   * Index of a stage that needs a person and therefore ended the run, or -1.
   * The run stops rather than carrying on past work that did not happen.
   */
  blockedAt: number
  /** Whatever the last stage produced. */
  outputs: FlowItem[]
}

export function createRun(stages: StageConfig[], inputs: FlowItem[]): FlowRun {
  return {
    stages,
    stageInputs: inputs.length ? [inputs] : [],
    history: [],
    stageIndex: 0,
    running: false,
    cancelled: false,
    blockedAt: -1,
    outputs: [],
  }
}

/* ── Preflight ───────────────────────────────────────────────────────── */

export interface PreflightProblem {
  index: number
  message: string
}

/**
 * Check a flow before running any of it.
 *
 * Refusing up front matters more here than in a single-document tool: each stage
 * rewrites real bytes, so a chain that cannot work is otherwise discovered only
 * after the user has waited — and after earlier stages produced work that is
 * now wasted.
 *
 * Only the *first* stage can be checked against real items. Later stages see
 * documents that do not exist yet (a split produces N new ones), so their
 * settings are checked against the batch defaults alone. That is deliberate: a
 * per-file override for stage 4 is keyed by an item id the runner will mint
 * later, and demanding it up front would make every flow unsavable.
 */
export function preflight(
  stages: StageConfig[],
  inputs: FlowItem[]
): { ok: true } | { ok: false; problems: PreflightProblem[] } {
  const problems: PreflightProblem[] = []
  const start = startArtifactFor(stages, inputs)

  for (const problem of validateFlow(stages, start)) {
    problems.push({ index: problem.index, message: problem.message })
  }

  // A flow that begins by capturing pages has nothing to be given: its files do
  // not exist until someone photographs them. Refusing it for want of an upload
  // would rule out the one job a scanner exists for.
  if (inputs.length === 0 && !needsNoInput(stages)) {
    problems.push({ index: -1, message: 'Add at least one file to run this flow.' })
  }

  stages.forEach((stage, index) => {
    if (getOp(stage.op).interactive) return
    // Stage 1 can be checked item by item, because its items exist. Later
    // stages cannot: a per-file answer for stage 4 is keyed by ids the runner
    // has not minted yet, so only the absence of *any* answer path is a problem.
    const missing = unanswerableParams(stage, index === 0)
    if (missing.length > 0) {
      problems.push({
        index,
        message: `Step ${index + 1} still needs ${missing.map((m) => m.label.toLowerCase()).join(', ')}.`,
      })
    }
  })

  return problems.length === 0 ? { ok: true } : { ok: false, problems }
}

/** Whether an operation can only be done by a person, in its own tool. */
export function isHandoff(op: OpId): boolean {
  return !!getOp(op).interactive
}

/* ── The run ─────────────────────────────────────────────────────────── */

export interface RunDeps {
  services?: FlowServices
  now?: () => Date
}

function seedRows(items: FlowItem[]): RunItem[] {
  return items.map((item) => ({
    id: item.id,
    name: item.name,
    status: 'pending',
    progress: 0,
    sizeIn: item.bytes.byteLength,
  }))
}

export interface RunTotals {
  done: number
  failed: number
  needsYou: number
  cancelled: number
  bytesIn: number
  bytesOut: number
}

function emptyTotals(): RunTotals {
  return { done: 0, failed: 0, needsYou: 0, cancelled: 0, bytesIn: 0, bytesOut: 0 }
}

/**
 * Run every stage, in order, over the batch.
 *
 * `concurrency` defaults to 2. pdf-lib's hot loops are synchronous, so extra
 * workers do not make the work finish sooner — they just spread a fixed budget
 * across more files, which reads as "every file is stuck" rather than "this is
 * going to take a while". Two is enough to keep one slow file from stalling the
 * visible progress of the rest.
 */
export async function runFlow(
  stages: StageConfig[],
  inputs: FlowItem[],
  options: RunOptions = {},
  deps: RunDeps = {}
): Promise<FlowRun> {
  const check = preflight(stages, inputs)
  if (!check.ok) throw new Error(check.problems.map((p) => p.message).join(' '))

  const hooks = options.hooks ?? {}
  const concurrency = Math.max(1, Math.min(4, options.concurrency ?? 2))
  const run = createRun(stages, inputs)
  run.running = true

  const startedAt = Date.now()
  const totals = emptyTotals()
  let current = inputs

  for (const [index, stage] of stages.entries()) {
    run.stageIndex = index
    const descriptor = getOp(stage.op)

    // A capture step is handed off even with nothing loaded, because the files
    // it produces are the reason there was nothing to load. Checking for empty
    // input first would end the run before reaching it.
    if (descriptor.interactive && current.length === 0 && stage.op === 'scan') {
      const stageRun: StageRun = {
        index,
        op: stage.op,
        status: 'done',
        // One row for the capture itself, since there is no file to hang one on.
        items: [{
          id: `capture-${index}`,
          name: 'Capture your pages',
          status: 'needs-you',
          progress: 0,
          handoffTool: descriptor.toolId as ToolId,
        }],
        progress: 1,
        startedAt: Date.now(),
        finishedAt: Date.now(),
      }
      run.history.push(stageRun)
      hooks.onStageEnd?.(stageRun)
      totals.needsYou += 1
      totals.done += 1
      run.blockedAt = index
      break
    }

    if (current.length === 0) {
      run.stageInputs[index] = []
      break
    }
    run.stageInputs[index] = current
    const op = stage.op
    const stageRun: StageRun = {
      index,
      op: stage.op,
      status: 'running',
      items: seedRows(current),
      progress: 0,
      startedAt: Date.now(),
    }
    hooks.onStageStart?.(stageRun)

    /* ── A step that needs a person ends the run, honestly ── */
    if (descriptor.interactive) {
      const tool = descriptor.toolId as ToolId
      stageRun.items = stageRun.items.map((row) => ({
        ...row,
        status: 'needs-you',
        handoffTool: tool,
        sizeOut: row.sizeIn,
      }))
      stageRun.status = 'done'
      stageRun.progress = 1
      stageRun.finishedAt = Date.now()
      run.history.push(stageRun)
      hooks.onStageEnd?.(stageRun)
      totals.needsYou += stageRun.items.length
      totals.done += stageRun.items.length
      totals.bytesIn += sum(stageRun.items.map((r) => r.sizeIn))
      totals.bytesOut += sum(stageRun.items.map((r) => r.sizeOut))
      run.blockedAt = index
      break
    }

    /* ── Cancellation, before any work ── */
    if (options.signal?.aborted) {
      finish(stageRun, 'cancelled')
      stageRun.items.forEach((row) => { row.status = 'cancelled' })
      run.history.push(stageRun)
      hooks.onStageEnd?.(stageRun)
      run.cancelled = true
      break
    }

    /**
     * Results are kept per row and flattened in *row* order at the end.
     *
     * With concurrency 2, whichever file happens to finish first would
     * otherwise land first in the output list — and since a later Merge
     * consumes that list in order, the merged page order would change from run
     * to run. Ordering is therefore decided by input position, not by timing.
     */
    const resultsByRow: FlowItem[][] = []
    // Progress is weighted by input size, so a 40MB scan does not make the bar
    // jump to 90% and a 40KB page finish make it look stuck.
    const weights = current.map((i) => Math.max(1, i.bytes.byteLength))
    const totalWeight = weights.reduce((a, b) => a + b, 0)
    let finishedWeight = 0

    let cursor = 0
    let stopped = false

    const contextFor = (rowIndex: number, onProgress: (p: number) => void): OpCtx => ({
      signal: options.signal,
      hooks,
      services: deps.services,
      now: deps.now,
      onProgress: (p) => {
        onProgress(Math.max(0, Math.min(1, p)))
        hooks.onItem?.(index, stageRun.items[rowIndex])
      },
    })

    /* ── The whole batch at once: merge, sort, rename, export ────────── */
    if (needsWholeSet(op)) {
      stageRun.items.forEach((row) => {
        row.status = 'running'
        hooks.onItem?.(index, row)
      })
      try {
        const result = await executeStage(
          stage,
          current,
          contextFor(0, (p) => {
            stageRun.progress = p
            stageRun.items.forEach((row) => {
              row.progress = p
              hooks.onItem?.(index, row)
            })
          })
        )
        resultsByRow[0] = result
        const sizeOut = result.reduce((s, i) => s + i.bytes.byteLength, 0)
        // Per-row sizes must be honest: assigning the batch total to every row
        // made Sort look like it grew each file and Merge look like 3×145KB.
        const bytesOf = new Map(result.map((i) => [i.id, i.bytes.byteLength]))
        stageRun.items.forEach((row, rowIndex) => {
          row.status = 'done'
          row.progress = 1
          if (op === 'sort') {
            // Reorder only: each file keeps its own bytes, found by id because
            // the order changed.
            row.sizeOut = bytesOf.get(row.id) ?? row.sizeIn
          } else if (op === 'rename') {
            // 1:1 in order, bytes untouched.
            row.sizeOut = result[rowIndex]?.bytes.byteLength ?? row.sizeIn
          } else {
            // Fan-in (merge) or collect (export): the total belongs to the
            // batch, not to any one row, so no per-row size is shown. The
            // merged/zip total is visible in the next stage and the outputs.
            row.sizeOut = undefined
          }
          totals.bytesIn += row.sizeIn ?? 0
        })
        totals.bytesOut += sizeOut
        totals.done += result.length
      } catch (err) {
        if (isAborted(err) || options.signal?.aborted) {
          stageRun.items.forEach((row) => { row.status = 'cancelled'; totals.cancelled += 1 })
          run.cancelled = true
        } else {
          // A merge either happened or it did not, so every row carries the
          // same error. Attributing it to one file would be a fiction.
          const message = err instanceof Error ? err.message : String(err)
          stageRun.items.forEach((row) => {
            row.status = 'failed'
            row.progress = 0
            row.error = message
            totals.failed += 1
          })
        }
      }
      stageRun.items.forEach((row) => hooks.onItem?.(index, row))
    } else {
      /* ── One item at a time, so a failure lands on a file ──────────── */
      const processOne = async (rowIndex: number): Promise<void> => {
        const item = current[rowIndex]
        const row = stageRun.items[rowIndex]
        row.status = 'running'
        row.progress = 0
        hooks.onItem?.(index, row)

        try {
          const result = await executeStage(
            stage,
            [item],
            contextFor(rowIndex, (p) => {
              row.progress = p
              stageRun.progress = Math.min(0.999, (finishedWeight + weights[rowIndex] * p) / totalWeight)
            })
          )
          row.status = 'done'
          row.progress = 1
          row.sizeOut = result.reduce((s, i) => s + i.bytes.byteLength, 0)
          row.warnings = result.flatMap((i) => i.warnings ?? [])
          totals.done += result.length
          totals.bytesIn += row.sizeIn ?? 0
          totals.bytesOut += row.sizeOut ?? 0
          resultsByRow[rowIndex] = result
        } catch (err) {
          if (isAborted(err) || options.signal?.aborted) {
            row.status = 'cancelled'
            row.progress = 0
            totals.cancelled += 1
          } else {
            row.status = 'failed'
            row.progress = 0
            row.error = err instanceof Error ? err.message : String(err)
            totals.failed += 1
            if (options.failFast) stopped = true
          }
        } finally {
          finishedWeight += weights[rowIndex]
          stageRun.progress = Math.min(1, finishedWeight / totalWeight)
          hooks.onItem?.(index, row)
        }
      }

      const workers = Array.from(
        { length: Math.min(concurrency, current.length) },
        async () => {
          while (!stopped && !options.signal?.aborted) {
            const rowIndex = cursor++
            if (rowIndex >= current.length) return
            await processOne(rowIndex)
          }
        }
      )
      await Promise.all(workers)
    }

    if (options.signal?.aborted) {
      run.cancelled = true
      finish(stageRun, 'cancelled')
    } else {
      finish(stageRun, stageRun.items.some((r) => r.status === 'failed') ? 'failed' : 'done')
    }

    run.history.push(stageRun)
    hooks.onItemList?.(index, stageRun.items)
    hooks.onStageEnd?.(stageRun)

    // A failed item stops here rather than carrying a broken document forward,
    // which is why the results — not `current` — become the next stage's input.
    //
    // Names are made unique here rather than only in a Rename step: most steps
    // generate names from the file they read, so a batch of three `scan.pdf`s
    // comes out of Metadata as three identically-named files, and three
    // identically-named downloads means two of them get lost somewhere.
    current = dedupeItemNames(resultsByRow.flat().filter(Boolean))

    if (options.spill && !run.cancelled) await spillAll(current, hooks)
  }

  run.running = false
  run.outputs = current

  const summary: RunSummary = {
    total: totals.done + totals.failed + totals.needsYou + totals.cancelled,
    done: totals.done,
    failed: totals.failed,
    needsYou: totals.needsYou,
    cancelled: totals.cancelled,
    bytesIn: totals.bytesIn,
    bytesOut: totals.bytesOut,
    durationMs: Date.now() - startedAt,
  }
  hooks.onDone?.(summary, current)

  return run
}

function finish(stageRun: StageRun, status: StageRun['status']): void {
  stageRun.status = status
  stageRun.finishedAt = Date.now()
  if (status !== 'cancelled') stageRun.progress = 1
}

function sum(values: (number | undefined)[]): number {
  return values.reduce<number>((a, b) => a + (b ?? 0), 0)
}

/**
 * Write every item's bytes out and drop them from memory.
 *
 * Bulk is where memory actually dies: forty 20MB PDFs held as bytes through
 * three rewrite stages each is far more than a phone will give up. Only items
 * that have not already been written out are touched.
 */
export async function spillAll(items: FlowItem[], hooks: RunHooks): Promise<void> {
  if (!hooks.onSpill) return
  for (const item of items) {
    if (item.spilled || item.bytes.byteLength === 0) continue
    await hooks.onSpill(item)
  }
}

/**
 * Retry only the files that failed.
 *
 * Its own action because the overwhelmingly common case is "one file was open
 * somewhere else and the write failed" — re-running forty files to fix one is
 * exactly the punishment the batch model exists to remove.
 */
export async function retryFailed(
  run: FlowRun,
  stageIndex: number,
  options: RunOptions = {},
  deps: RunDeps = {},
  /**
   * The builder's current stages. A retry that reuses the snapshot from the
   * failed run ignores whatever the user fixed since (a longer password, a
   * corrected range) and fails identically — which reads as "retry does
   * nothing". Pass the live stages so the fix is what actually runs.
   */
  freshStages?: StageConfig[]
): Promise<FlowRun> {
  const stageRun = run.history[stageIndex]
  if (!stageRun) return run

  const failed = stageRun.items.filter((r) => r.status === 'failed').map((r) => r.id)
  if (failed.length === 0) return run

  const inputs = (run.stageInputs[stageIndex] ?? []).filter((i) => failed.includes(i.id))
  if (inputs.length === 0) return run

  // Only adopt the live config when it describes the same chain: if stages
  // were added or removed since the run, indices no longer line up and the
  // snapshot is the only honest thing to re-run.
  const useFresh =
    freshStages && freshStages.length === run.stages.length ? freshStages : undefined
  const stages = useFresh ? useFresh.slice(stageIndex) : run.stages.slice(stageIndex)

  const rest = await runFlow(stages, inputs, { ...options, failFast: false }, deps)

  // The retry ran a slice, so its stage indices restart at 0 — shift them back
  // onto the full chain before splicing, and replace every entry the retry
  // re-ran (not just one: a multi-stage retry produces several).
  const history = rest.history.map((h) => ({ ...h, index: h.index + stageIndex }))
  const nextHistory = [...run.history]
  nextHistory.splice(stageIndex, rest.history.length, ...history)
  const nextInputs = [...run.stageInputs]
  nextInputs.splice(stageIndex, rest.stageInputs.length, ...rest.stageInputs)

  // A new object, not a mutation: the caller sets this as React state, and
  // setting the same mutated reference would not re-render — another way
  // retry looked like it did nothing.
  // *Union* the outputs rather than replacing them: a failed file produced
  // nothing, so its absence from the original outputs is why the retry has
  // something to add — overwriting would throw away the files that worked.
  return {
    ...run,
    stages: useFresh ? [...useFresh] : run.stages,
    history: nextHistory,
    stageInputs: nextInputs,
    outputs: mergeById(run.outputs, rest.outputs),
    stageIndex: stageIndex + rest.stageIndex,
    cancelled: rest.cancelled,
    blockedAt: rest.blockedAt === -1 ? run.blockedAt : stageIndex + rest.blockedAt,
  }
}

/** Later entries win on an id collision, order otherwise preserved. */
function mergeById(existing: FlowItem[], added: FlowItem[]): FlowItem[] {
  const out = [...existing]
  for (const item of added) {
    const at = out.findIndex((i) => i.id === item.id)
    if (at === -1) out.push(item)
    else out[at] = item
  }
  return out
}

/** The items a given stage received, for an already-finished run. */
export function inputsOfStage(run: FlowRun, stageIndex: number): FlowItem[] {
  return run.stageInputs[stageIndex] ?? []
}
