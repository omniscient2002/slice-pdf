import { makeFlow, type UserFlow } from './flowStore'
import { makeStage, startArtifactFor, validateFlow } from './flowGraph'
import type { StageConfig } from './flowTypes'

/**
 * Ready-made flows for the jobs people actually repeat.
 *
 * The builder still lets anyone compose their own chain, but most sessions are
 * one of a handful of errands — shrink files for email, split a scan into
 * parts, merge receipts into one document, digitise paper, stamp and lock a
 * contract, or rescue a damaged file. Each preset is a full, legal chain with
 * batch defaults filled in; per-file decisions are left empty on purpose, so
 * the flow asks again for the files it runs on rather than replaying answers
 * about files that are long gone.
 *
 * A preset never carries a password: Protect steps arrive with the field
 * blank, the builder refuses to run until it is set, and the hint tells the
 * user exactly which step wants it.
 */

export interface FlowPreset {
  /** Stable key, used for React keys and tests — never a flow id. */
  id: string
  name: string
  /** One line, shown under the name in the picker. */
  description: string
  /** What the user still has to fill in after tapping Use, if anything. */
  fillIn?: string
  stages: StageConfig[]
}

function preset(
  id: string,
  name: string,
  description: string,
  stages: StageConfig[],
  fillIn?: string
): FlowPreset {
  // Fail fast in development: a preset that cannot run is worse than none.
  const start = startArtifactFor(stages, [])
  const problems = validateFlow(stages, start)
  if (problems.length > 0) {
    throw new Error(`Preset "${name}" is not runnable: ${problems.map((p) => p.message).join(' ')}`)
  }
  return fillIn ? { id, name, description, fillIn, stages } : { id, name, description, stages }
}

export const FLOW_PRESETS: FlowPreset[] = [
  preset(
    'shrink-for-sharing',
    'Shrink for sharing',
    'Compress every file, then name the results. The classic email attachment run.',
    [
      makeStage('compress'),
      makeStage('rename'),
    ]
  ),
  preset(
    'split-and-shrink',
    'Split, shrink & name',
    'Cut each file into parts, compress every part, then name them all.',
    [
      makeStage('split'),
      makeStage('compress'),
      makeStage('rename'),
    ]
  ),
  preset(
    'merge-into-one',
    'Merge into one',
    'Sort the batch, merge it into a single document, compress and name it.',
    [
      makeStage('sort'),
      makeStage('merge'),
      makeStage('compress'),
      makeStage('rename'),
    ]
  ),
  preset(
    'scan-paperwork',
    'Scan paperwork',
    'Capture pages with the camera, compress each document, then name them. Needs no files up front.',
    [
      makeStage('scan'),
      makeStage('compress'),
      makeStage('rename'),
    ]
  ),
  preset(
    'stamp-and-lock',
    'Stamp & lock',
    'Watermark every file CONFIDENTIAL, then encrypt with your own password.',
    [
      makeStage('stamps'),
      makeStage('protect'),
    ],
    'Set your password on the Protect step before running.'
  ),
  preset(
    'fix-shrink-name',
    'Fix, shrink & name',
    'Rebuild damaged files, compress them, then name the results.',
    [
      makeStage('repair'),
      makeStage('compress'),
      makeStage('rename'),
    ]
  ),
  preset(
    'pdf-to-word',
    'PDF to Word',
    'Compress, then convert every file into an editable Word document.',
    [
      makeStage('compress'),
      makeStage('convert'),
    ]
  ),
]

/**
 * A fresh, ownable copy of a preset: new flow id, new stage objects, no
 * per-file answers. The preset itself stays pristine no matter what the user
 * changes afterwards.
 */
export function instantiatePreset(presetDef: FlowPreset, name = presetDef.name): UserFlow {
  return makeFlow(
    presetDef.stages.map((s) => ({ op: s.op, defaults: { ...s.defaults }, overrides: {} })),
    name
  )
}
