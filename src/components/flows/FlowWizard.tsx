import { AlertTriangle, ArrowLeft, ArrowRight, Check, Download, Lock, Play, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { getOp, type OpId } from '../../services/operations'
import {
  ARTIFACT_LABEL, currentArtifact, missingParams, nearestLegalSlot, nextOptions,
  validateFlow, type ArtifactKind,
} from '../../services/flowGraph'
import { dockInputsFor, type DockOutputs } from '../../services/flowDock'
import type { FlowItem, StageConfig } from '../../services/flowTypes'
import { download, formatBytes } from '../../services/fileHelpers'
import { Upload } from '../Upload'
import { StageFields } from './StageFields'
import { StageWorkstation } from './StageWorkstation'

/**
 * The flow builder as a wizard: one step per screen.
 *
 * Files → Stage 1 → Stage 2 → … → Final. Each stage docks its outputs into the
 * next, the stepper jumps straight back to any earlier stage, and nothing is
 * lost by going back — docks and per-file done marks survive navigation and
 * are only cleared when the settings they were built on change.
 *
 * Step numbering: 0 = files, 1..N = stages, N+1 = final review.
 */

const GROUP_ORDER = ['Fix', 'Shape', 'Size', 'Mark up', 'Info', 'Name', 'Finish'] as const

export interface FlowWizardProps {
  stages: StageConfig[]
  items: FlowItem[]
  docks: DockOutputs
  doneMarks: Record<number, Record<string, true>>
  start: ArtifactKind
  producesOwnFiles: boolean
  blockingProblem: string | null
  running: boolean
  step: number
  onStep: (step: number) => void
  onInsert: (op: OpId, at: number) => void
  onMoveStage: (from: number, to: number) => void
  onRemove: (index: number) => void
  onUpdate: (index: number, stage: StageConfig) => void
  onDock: (stageIndex: number, outputs: FlowItem[]) => void
  onDoneChange: (stageIndex: number, done: Record<string, true>) => void
  onOpenScanner: (stageIndex: number) => void
  onRun: () => void
  onClearFiles: () => void
  onClearDocks: () => void
}

export function FlowWizard(props: FlowWizardProps) {
  const { stages, step } = props
  const finalStep = stages.length + 1
  const clamped = Math.max(0, Math.min(step, finalStep))

  return (
    <div className="flowWizard">
      <FlowStepper
        stages={stages}
        items={props.items}
        docks={props.docks}
        step={clamped}
        onStep={props.onStep}
      />
      <div className="flowBuilder">
        <div className="flowBuilderMain">
          {clamped === 0 && <FilesStep {...props} />}
          {clamped >= 1 && clamped <= stages.length && (
            <StageStep {...props} stageIndex={clamped - 1} />
          )}
          {clamped === finalStep && <FinalStep {...props} />}
        </div>
        <Palette
          stages={stages}
          start={props.start}
          after={clamped >= 1 && clamped <= stages.length ? clamped : stages.length}
          onInsert={props.onInsert}
        />
      </div>
    </div>
  )
}

/* ── The stepper: files, every stage, final ─────────────────────────── */

function FlowStepper({
  stages, items, docks, step, onStep,
}: {
  stages: StageConfig[]
  items: FlowItem[]
  docks: DockOutputs
  step: number
  onStep: (step: number) => void
}) {
  const finalStep = stages.length + 1
  const missingFor = (index: number): boolean =>
    missingParams(stages[index], dockInputsFor(index, items, docks) ?? undefined).length > 0

  return (
    <nav className="flowStepper" aria-label="Flow steps">
      <ol>
        <li data-current={step === 0 ? 'true' : 'false'}>
          <button type="button" onClick={() => onStep(0)} aria-current={step === 0 ? 'step' : undefined}>
            <span className="flowStepperNum">Files</span>
            <span className="flowStepperCount">{items.length}</span>
          </button>
        </li>
        {stages.map((stage, i) => (
          <li key={`${stage.op}-${i}`} data-current={step === i + 1 ? 'true' : 'false'}>
            <button
              type="button"
              onClick={() => onStep(i + 1)}
              aria-current={step === i + 1 ? 'step' : undefined}
              aria-label={`Stage ${i + 1}: ${getOp(stage.op).label}`}
            >
              <span className="flowStepperNum">{i + 1}</span>
              <span className="flowStepperLabel">{getOp(stage.op).label}</span>
              {i in docks
                ? <Check size={13} className="flowBadgeOk" aria-label="docked" />
                : missingFor(i)
                  ? <AlertTriangle size={13} className="flowBadgeBad" aria-label="needs setting" />
                  : null}
            </button>
          </li>
        ))}
        <li data-current={step === finalStep ? 'true' : 'false'}>
          <button
            type="button" onClick={() => onStep(finalStep)}
            aria-current={step === finalStep ? 'step' : undefined}
          >
            <span className="flowStepperNum">Final</span>
          </button>
        </li>
      </ol>
    </nav>
  )
}

/* ── Step 0: the files ──────────────────────────────────────────────── */

function FilesStep({
  items, producesOwnFiles, stages, onClearFiles, onStep,
}: FlowWizardProps) {
  return (
    <section className="flowInputs">
      <h3 className="flowInputsTitle">
        Files <span className="flowInputsCount">{items.length}</span>
      </h3>
      {items.length === 0 ? (
        <>
          <p className="flowsSub">
            Add the PDFs this flow should run on. They never leave this device, and the flow is
            saved without them.
          </p>
          <Upload />
        </>
      ) : !producesOwnFiles && (
        <>
          <ul className="flowInputList">
            {items.slice(0, 8).map((item) => (
              <li key={item.id} className="flowInputItem">
                <span className="flowInputName">{item.name}</span>
                <span className="flowInputMeta">
                  {item.pages}p · {formatBytes(item.bytes.byteLength)}
                  {item.encrypted && <span className="flowChip flowChipLock">locked</span>}
                </span>
              </li>
            ))}
            {items.length > 8 && <li className="flowInputMore">and {items.length - 8} more</li>}
          </ul>
          <div className="flowActions flowActionsTight">
            <button className="secondary" onClick={onClearFiles}>Clear files</button>
          </div>
        </>
      )}
      {items.length === 0 && !producesOwnFiles && stages.length > 0 && (
        <p className="flowNote flowNoteWarn">
          This flow has nothing to run on. Add files, or make the first step a Scan so the documents come from the scanner instead.
        </p>
      )}
      {items.length === 0 && !producesOwnFiles && stages.length === 0 && (
        <p className="flowNote">
          Add files to run on — or drag in a Scan first, which needs none, because it creates its own documents from the camera.
        </p>
      )}
      <div className="flowActions">
        <button
          type="button" className="primary" disabled={stages.length === 0}
          onClick={() => onStep(stages.length > 0 ? 1 : 0)}
        >
          Next: Stage 1 <ArrowRight size={15} />
        </button>
      </div>
    </section>
  )
}

/* ── Steps 1..N: one focused stage ──────────────────────────────────── */

function StageStep(props: FlowWizardProps & { stageIndex: number }) {
  const { stages, stageIndex, items, docks, step, start } = props
  const stage = stages[stageIndex]
  if (!stage) return null
  const descriptor = getOp(stage.op)
  const inputs = dockInputsFor(stageIndex, items, docks)
  const missing = missingParams(stage, inputs ?? undefined)
  const needsWholeSet = ['merge', 'sort', 'rename', 'export'].includes(stage.op)
  const isLast = stageIndex === stages.length - 1
  const endArtifact = currentArtifact(stages, start)
  const complete = endArtifact !== 'pdf' && endArtifact !== 'locked-pdf'

  return (
    <div>
      <div className="flowStepNav">
        <span className="flowStepNavPos">Stage {stageIndex + 1} of {stages.length}</span>
      </div>

      <div className="flowStep" data-ready={missing.length === 0 ? 'true' : 'false'}>
        <span className="flowStepNum">{stageIndex + 1}</span>
        <div className="flowStepBody">
          <div className="flowStepHead">
            <span className="flowStepName">{descriptor.label}</span>
            {descriptor.interactive && <span className="flowStepTag">needs you</span>}
            {needsWholeSet && <span className="flowStepTag flowStepTagWide">whole batch</span>}
            {missing.length > 0 && (
              <span className="flowStepNeeds">
                needs {missing.map((m) => m.label.toLowerCase()).join(', ')}
              </span>
            )}
          </div>
          <p className="flowStepSummary">{descriptor.summary}</p>

          {isLast && complete && (
            <p className="flowNote">
              <Lock size={13} /> Nothing can follow a {ARTIFACT_LABEL[endArtifact]}, so the flow ends here.
              Remove a step to keep building.
            </p>
          )}

          <StageFields stage={stage} onChange={(next) => props.onUpdate(stageIndex, next)} />

          <div className="flowStepActions">
            <button
              type="button" className="flowIconBtn"
              disabled={stageIndex === 0}
              onClick={() => props.onMoveStage(stageIndex, stageIndex - 1)}
              aria-label={`Move ${descriptor.label} earlier`}
              title={`Move ${descriptor.label} earlier`}
            >
              <ArrowLeft size={15} />
            </button>
            <button
              type="button" className="flowIconBtn"
              disabled={stageIndex === stages.length - 1}
              onClick={() => props.onMoveStage(stageIndex, stageIndex + 1)}
              aria-label={`Move ${descriptor.label} later`}
              title={`Move ${descriptor.label} later`}
            >
              <ArrowRight size={15} />
            </button>
            <button
              type="button" className="flowIconBtn"
              onClick={() => props.onRemove(stageIndex)}
              aria-label={`Remove ${descriptor.label}`}
              title={`Remove ${descriptor.label}`}
            >
              <Trash2 size={15} />
            </button>
          </div>

          <StageWorkstation
            stage={stage}
            stageIndex={stageIndex}
            isLast={stageIndex === stages.length - 1}
            inputs={inputs}
            docked={docks[stageIndex]}
            done={props.doneMarks[stageIndex] ?? {}}
            onDoneChange={(done) => props.onDoneChange(stageIndex, done)}
            onChange={(next) => props.onUpdate(stageIndex, next)}
            onDock={(i, outputs) => props.onDock(i, outputs)}
            onOpenScanner={() => props.onOpenScanner(stageIndex)}
          />
        </div>
      </div>

      <div className="flowStepNav">
        <button type="button" className="secondary" onClick={() => props.onStep(step - 1)}>
          <ArrowLeft size={15} /> Back
        </button>
        <button type="button" className="primary" onClick={() => props.onStep(step + 1)}>
          {stageIndex === stages.length - 1 ? 'Next: Final' : `Next: Stage ${stageIndex + 2}`} <ArrowRight size={15} />
        </button>
      </div>
    </div>
  )
}

/* ── Final step: review, then run ───────────────────────────────────── */

function FinalStep(props: FlowWizardProps) {
  const { stages, items, docks, blockingProblem, running } = props
  const artifact = currentArtifact(stages, props.start)
  const complete = artifact !== 'pdf' && artifact !== 'locked-pdf'
  const problems = validateFlow(stages, props.start)

  return (
    <div>
      <div className="flowStepNav">
        <button type="button" className="secondary" onClick={() => props.onStep(props.step - 1)}>
          <ArrowLeft size={15} /> Back
        </button>
      </div>

      <section className="flowInputs">
        <h3 className="flowInputsTitle">Review</h3>
        {stages.length === 0 ? (
          <p className="flowNote">Drag a step in to start.</p>
        ) : (
          <ol className="flowReviewList">
            {stages.map((stage, i) => {
              const inputs = dockInputsFor(i, items, docks)
              const out = docks[i]
              return (
                <li key={`${stage.op}-${i}`} className="flowReviewItem">
                  <button type="button" className="flowReviewOpen" onClick={() => props.onStep(i + 1)}>
                    <span className="flowStepNum">{i + 1}</span>
                    <span className="flowStepName">{getOp(stage.op).label}</span>
                  </button>
                  <span className="flowReviewMeta">
                    {out
                      ? `${inputs?.length ?? 0} in → ${out.length} docked`
                      : inputs === null
                        ? 'waiting on previous dock'
                        : `${inputs.length} file${inputs.length === 1 ? '' : 's'} ready to dock`}
                  </span>
                </li>
              )
            })}
          </ol>
        )}
        {complete && stages.length > 0 && (
          <p className="flowNote">
            The last step produces a <strong>{ARTIFACT_LABEL[artifact]}</strong> — nothing can follow it.
          </p>
        )}
        {problems.length > 0 && (
          <p className="flowNote flowNoteWarn">{problems[0].message}</p>
        )}
      </section>

      {stages.length > 0 && docks[stages.length - 1] && (
        <DockedFinal outputs={docks[stages.length - 1]} onClear={props.onClearDocks} />
      )}

      <div className="flowActions">
        <button
          type="button"
          className="primary"
          onClick={props.onRun}
          disabled={running || !!blockingProblem}
          title={blockingProblem ?? undefined}
        >
          <Play size={16} /> Run on {items.length} file{items.length === 1 ? '' : 's'}
        </button>
      </div>
      {blockingProblem && stages.length > 0 && (
        <p className="flowNote flowNoteWarn">{blockingProblem}</p>
      )}
    </div>
  )
}

function DockedFinal({ outputs, onClear }: { outputs: FlowItem[]; onClear: () => void }) {
  const saveOne = (item: FlowItem) => {
    void download(item.name, item.bytes, item.type).then(() => {
      toast.success(`${item.name} downloaded.`)
    })
  }
  const saveAll = async () => {
    if (outputs.length === 1) {
      saveOne(outputs[0])
      return
    }
    try {
      const { buildZip } = await import('../../services/fileHelpers')
      const zip = await buildZip(outputs.map((i) => ({ name: i.name, bytes: i.bytes })))
      await download('flow-docked.zip', zip, 'application/zip')
      toast.success(`${outputs.length} docked files, zipped.`)
    } catch {
      toast.error('Could not make the zip. Try downloading them one at a time.')
    }
  }
  return (
    <section className="flowInputs">
      <h3 className="flowInputsTitle">
        Docked output <span className="flowInputsCount">{outputs.length}</span>
      </h3>
      <ul className="flowInputList">
        {outputs.slice(0, 8).map((item) => (
          <li key={item.id} className="flowInputItem">
            <span className="flowInputName">{item.name}</span>
            <span className="flowInputMeta">{item.pages}p · {formatBytes(item.bytes.byteLength)}</span>
            <button
              type="button" className="flowIconBtn" aria-label={`Download ${item.name}`}
              onClick={() => saveOne(item)}
            >
              <Download size={14} />
            </button>
          </li>
        ))}
        {outputs.length > 8 && <li className="flowInputMore">and {outputs.length - 8} more</li>}
      </ul>
      <div className="flowActions flowActionsTight">
        <button className="primary" onClick={() => void saveAll()}>
          <Download size={15} /> {outputs.length === 1 ? 'Download' : 'Download all as zip'}
        </button>
        <button className="secondary" onClick={onClear}>Clear docks</button>
      </div>
    </section>
  )
}

/* ── The operation palette ──────────────────────────────────────────── */

function Palette({
  stages, start, after, onInsert,
}: {
  stages: StageConfig[]
  start: ArtifactKind
  /** Insert position: just after the focused stage. */
  after: number
  onInsert: (op: OpId, at: number) => void
}) {
  const options = nextOptions(stages, start)
  const add = (op: OpId) => {
    const allowed = options.find((o) => o.op === op)?.allowed
    if (!allowed) return
    onInsert(op, nearestLegalSlot(stages, op, after, start))
  }

  return (
    <aside className="flowPalette" aria-label="Operations">
      <div className="flowPaletteHead">
        <h3 className="flowPaletteTitle">Operations</h3>
      </div>
      <p className="flowPaletteHelp">
        Add a step after the one you are on. Every option says when it cannot go here.
      </p>
      {/* The palette is never gated behind having files. Gating it meant a
          flow that begins by scanning could never be built, since choosing
          Scan is what removes the need for files in the first place. */}
      {stages.length === 0 && (
        <p className="flowNote">Drag a step in to start — Scan is the one that needs no files.</p>
      )}
      <div className="flowPickerGroups" role="group" aria-label="Operations you can add to this flow">
        {GROUP_ORDER.map((group) => {
          const inGroup = options.filter((o) => getOp(o.op).group === group)
          if (inGroup.length === 0) return null
          return (
            <div key={group} role="group" aria-label={group} className="flowPickerGroup">
              <p className="flowPickerLegend" aria-hidden="true">{group}</p>
              <div className="flowPickerItems">
                {inGroup.map(({ op, allowed, reason }) => (
                  <button
                    key={op}
                    type="button"
                    className="flowOp"
                    data-allowed={allowed ? 'true' : 'false'}
                    disabled={!allowed}
                    title={reason ?? getOp(op).label}
                    onClick={() => add(op)}
                  >
                    <span className="flowOpLabel">{getOp(op).label}</span>
                    <span className="flowOpSummary">{getOp(op).summary}</span>
                    {!allowed && reason && <span className="flowOpReason">{reason}</span>}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </aside>
  )
}
