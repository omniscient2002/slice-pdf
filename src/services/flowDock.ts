import { executeStage, type OpCtx } from './flowExecutor'
import { needsWholeSet } from './flowGraph'
import { dedupeItemNames } from './naming'
import { itemsFromOutputs } from './flowTypes'
import type { FlowItem, StageConfig } from './flowTypes'
import type { ProcessedOutput } from '../types'

/**
 * The dock model.
 *
 * A flow runs stage-by-stage, not all-at-once. The user works the files of
 * stage N one after another (one focused file, Prev/Next, per-file settings),
 * then *docks* them: stage N executes over its dock inputs and its outputs
 * become the dock inputs of stage N+1.
 *
 * `outputs[i]` = outputs of stage `i` after docking. Inputs of stage 0 are the
 * uploaded batch; inputs of stage i>0 are `outputs[i-1]`. Absent key = that
 * stage has not docked yet, so the UI says "dock Stage N first".
 */

export type DockOutputs = Record<number, FlowItem[]>

/** Inputs stage `index` should work on, or null when the previous dock is missing. */
export function dockInputsFor(
  stageIndex: number,
  initial: FlowItem[],
  outputs: DockOutputs
): FlowItem[] | null {
  if (stageIndex === 0) return initial
  if (!(stageIndex - 1 in outputs)) return null
  return outputs[stageIndex - 1]
}

/**
 * Execute one stage over its dock inputs.
 *
 * Mirrors the per-stage behaviour of `runFlow` (whole-set ops run once,
 * lane ops run per item inside `executeStage`, names deduped) without running
 * the rest of the chain. A single bad file fails the dock loudly so the user
 * fixes it before anything downstream is built on broken bytes.
 */
export async function dockStage(
  stage: StageConfig,
  inputs: FlowItem[],
  ctx: OpCtx = {}
): Promise<FlowItem[]> {
  if (inputs.length === 0 && stage.op !== 'scan') return []
  const out = await executeStage(stage, inputs, ctx)
  return dedupeItemNames(out)
}

/** Whether this stage is worked file-by-file or as one batch dock. */
export function isBatchDock(op: StageConfig['op']): boolean {
  return needsWholeSet(op)
}

/**
 * Turn scanned documents into dock items for the next stage.
 *
 * The scanner hands over N staged documents (each with real PDF bytes); all
 * of them dock, not just the first. Names are deduped so three
 * `Document_1.pdf` scans do not overwrite each other downstream.
 */
export async function dockScanDocs(
  outputs: Pick<ProcessedOutput, 'id' | 'name' | 'bytes' | 'type'>[]
): Promise<FlowItem[]> {
  const items = await itemsFromOutputs(
    outputs.map((o) => ({ id: o.id, name: o.name, bytes: o.bytes, type: o.type }))
  )
  return dedupeItemNames(items)
}
