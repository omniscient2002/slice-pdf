import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Camera, Check, Dock, LoaderCircle } from 'lucide-react'
import { toast } from 'sonner'
import type { FlowItem, StageConfig } from '../../services/flowTypes'
import {
  clearOverride, missingParams, paramsFor, perFileParams, resolveParams,
  setDefault, setOverride, supportsPerFile,
} from '../../services/flowGraph'
import { dockStage, isBatchDock } from '../../services/flowDock'
import { getOp } from '../../services/operations'
import { formatBytes } from '../../services/fileHelpers'
import { PagePicker } from './editors/PagePicker'
import { LevelMeter } from './editors/LevelMeter'

/**
 * Work one stage file-by-file, then dock the results to the next stage.
 *
 * The batch table shows every file at once, which is fine for checking but
 * poor for doing: a split needs the pages in front of you, one document at a
 * time. This shows one focused file with its full editor, Prev/Next to walk
 * the queue, "Done" per file, and a single Dock button that executes this
 * stage only and hands its outputs to the next stage as dock inputs.
 */

export interface StageWorkstationProps {
  stage: StageConfig
  stageIndex: number
  isLast: boolean
  /** Dock inputs for this stage, or null when the previous stage docked nothing yet. */
  inputs: FlowItem[] | null
  /** Already-docked outputs of this stage, if any. */
  docked: FlowItem[] | undefined
  /**
   * Which input files are worked and done, keyed by item id. Owned by the
   * parent so going Back and forth between stages never loses the marks —
   * only new inputs reset them.
   */
  done: Record<string, true>
  onDoneChange: (done: Record<string, true>) => void
  onChange: (next: StageConfig) => void
  onDock: (stageIndex: number, outputs: FlowItem[]) => void
  onOpenScanner?: () => void
}

export function StageWorkstation({
  stage, stageIndex, isLast, inputs, docked, done, onDoneChange,
  onChange, onDock, onOpenScanner,
}: StageWorkstationProps) {
  const descriptor = getOp(stage.op)
  const batch = isBatchDock(stage.op)
  const [focus, setFocus] = useState(0)
  const [docking, setDocking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const files = inputs ?? []
  const fileKey = files.map((f) => f.id).join(',')
  const doneCount = useMemo(() => files.filter((f) => done[f.id]).length, [files, done])

  // A new file set is a new queue: reset focus. Done marks live upstairs and
  // are cleared there when the inputs change.
  useEffect(() => {
    setFocus(0)
    setError(null)
  }, [stage.op, fileKey])

  const missing = useMemo(
    () => missingParams(stage, files.length ? files : undefined),
    [stage, files]
  )

  if (inputs === null) {
    return (
      <div className="flowWorkstation" role="dialog" aria-label={`${descriptor.label} workstation`}>
        <p className="flowPickerNote">
          Dock Stage {stageIndex} first — Stage {stageIndex + 1} works on what Stage {stageIndex} produced,
          and there is nothing docked yet.
        </p>
      </div>
    )
  }

  /* ── Scan produces its files in the scanner, not here ── */
  if (stage.op === 'scan') {
    return (
      <div className="flowWorkstation" role="dialog" aria-label="Scan workstation">
        <div className="flowWorkHead">
          <div>
            <h3 className="flowInspectorTitle">Scan — capture, then dock all</h3>
            <p className="flowInspectorSub">
              Capture as many documents as you need. Every staged document docks to the next
              stage together — never just the first one.
            </p>
          </div>
        </div>
        {docked && docked.length > 0 ? (
          <ul className="flowInputList">
            {docked.map((d) => (
              <li key={d.id} className="flowInputItem">
                <span className="flowInputName">{d.name}</span>
                <span className="flowInputMeta">{d.pages}p · {formatBytes(d.bytes.byteLength)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flowPickerNote">Nothing docked from the scanner yet.</p>
        )}
        <div className="flowWorkActions">
          <button type="button" className="primary" onClick={onOpenScanner}>
            <Camera size={15} /> Open scanner
          </button>
        </div>
      </div>
    )
  }

  if (files.length === 0) {
    return (
      <div className="flowWorkstation" role="dialog" aria-label={`${descriptor.label} workstation`}>
        <p className="flowPickerNote">No files reached this stage. Dock the previous stage first.</p>
      </div>
    )
  }

  /* ── Whole-batch stages dock in one go ── */
  if (batch || !supportsPerFile(stage.op)) {
    return (
      <div className="flowWorkstation" role="dialog" aria-label={`${descriptor.label} workstation`}>
        <div className="flowWorkHead">
          <div>
            <h3 className="flowInspectorTitle">{descriptor.label} — whole batch</h3>
            <p className="flowInspectorSub">
              This step works on the whole batch at once: it reads all {files.length} file{files.length === 1 ? '' : 's'} together
              ({descriptor.summary.toLowerCase()}). One dock carries the whole batch.
            </p>
          </div>
        </div>
        {stage.op === 'rename' && (
          <RenameOverrides stage={stage} items={files} onChange={onChange} />
        )}
        {missing.length > 0 && (
          <p className="flowInspectorWarn">
            Still needed: {missing.map((m) => m.label.toLowerCase()).join(', ')}.
          </p>
        )}
        {docked && <DockedNote docked={docked} isLast={isLast} stageIndex={stageIndex} />}
        {error && <p className="flowInspectorWarn">{error}</p>}
        <div className="flowWorkActions">
          <button
            type="button"
            className="primary"
            disabled={docking || missing.length > 0}
            onClick={() => void doDock()}
          >
            {docking ? <LoaderCircle size={15} className="spin" /> : <Dock size={15} />}
            {docked
              ? `Re-dock ${files.length} file${files.length === 1 ? '' : 's'}`
              : isLast ? `Dock final output (${files.length})` : `Dock ${files.length} to Stage ${stageIndex + 2}`}
          </button>
        </div>
      </div>
    )
  }

  /* ── Lane stages: one focused file at a time ── */
  const current = files[Math.min(focus, files.length - 1)]
  const allDone = doneCount === files.length
  const nextIndex = files.findIndex((f) => !done[f.id])
  // What this file carries beyond the batch setting, shown beside its name so
  // per-file decisions stay visible while stepping through the queue.
  const customText = (() => {
    if (stage.op === 'split') {
      const v = resolveParams(stage, current.id).ranges
      return typeof v === 'string' && v.trim() ? v.trim() : null
    }
    if (stage.op === 'compress') {
      const v = stage.overrides[current.id]?.level
      return typeof v === 'string' && v ? v : null
    }
    if (stage.op === 'rename') {
      const v = stage.overrides[current.id]?.template
      return typeof v === 'string' && v.trim() ? v.trim() : null
    }
    return null
  })()

  async function doDock() {
    setDocking(true)
    setError(null)
    try {
      const outputs = await dockStage(stage, files)
      onDock(stageIndex, outputs)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not dock this stage.'
      setError(message)
      toast.error(message)
    } finally {
      setDocking(false)
    }
  }

  return (
    <div className="flowWorkstation" role="dialog" aria-label={`${descriptor.label} workstation`}>
      <div className="flowWorkHead">
        <div>
          <h3 className="flowInspectorTitle">
            {descriptor.label} — file {Math.min(focus + 1, files.length)} of {files.length}
            {doneCount > 0 && <span className="flowInspectorBadge">{doneCount}/{files.length} done</span>}
          </h3>
          <p className="flowInspectorSub">
            Work each file one after another, mark it done, then dock them all to the next stage together.
          </p>
        </div>
      </div>

      <div className="flowWorkQueue" role="tablist" aria-label="Files in this stage">
        <button
          type="button" className="flowIconBtn" aria-label="Previous file"
          disabled={focus <= 0} onClick={() => setFocus((f) => Math.max(0, f - 1))}
        >
          <ArrowLeft size={15} />
        </button>
        <span className="flowWorkCurrent" title={current.name}>
          {current.name} · {current.pages}p
          {customText && <span className="flowChip">{customText}</span>}
          {done[current.id] && <Check size={13} className="flowBadgeOk" />}
        </span>
        <button
          type="button" className="flowIconBtn" aria-label="Next file"
          disabled={focus >= files.length - 1} onClick={() => setFocus((f) => Math.min(files.length - 1, f + 1))}
        >
          <ArrowRight size={15} />
        </button>
      </div>

      <SingleFileEditor stage={stage} item={current} onChange={onChange} />

      {missing.length > 0 && (
        <p className="flowInspectorWarn">
          Still needed: {missing.map((m) => m.label.toLowerCase()).join(', ')}.
        </p>
      )}
      {error && <p className="flowInspectorWarn">{error}</p>}
      {docked && <DockedNote docked={docked} isLast={isLast} stageIndex={stageIndex} />}

      <div className="flowWorkActions">
        {!done[current.id] ? (
          <button
            type="button" className="secondary"
            onClick={() => {
              onDoneChange({ ...done, [current.id]: true as const })
              if (focus < files.length - 1) setFocus(focus + 1)
            }}
          >
            <Check size={15} /> Done — next file
          </button>
        ) : (
          <button
            type="button" className="secondary"
            onClick={() => {
              const next = { ...done }
              delete next[current.id]
              onDoneChange(next)
            }}
          >
            Reopen this file
          </button>
        )}
        <button
          type="button" className="primary"
          disabled={docking || !allDone || missing.length > 0}
          title={!allDone ? `Work all ${files.length} files first (${doneCount}/${files.length} done)` : undefined}
          onClick={() => void doDock()}
        >
          {docking ? <LoaderCircle size={15} className="spin" /> : <Dock size={15} />}
          {docked ? 'Re-dock to next stage' : isLast ? 'Dock final output' : `Dock ${files.length} to Stage ${stageIndex + 2}`}
        </button>
      </div>
      {!allDone && nextIndex !== -1 && nextIndex !== focus && (
        <button type="button" className="flowLinkBtn" onClick={() => setFocus(nextIndex)}>
          Jump to next undone file ({files[nextIndex].name})
        </button>
      )}
    </div>
  )
}

/**
 * One name box per file on the batch Rename step.
 *
 * Rename docks the whole batch at once (dedupe needs every name), but the
 * names themselves are still per-file decisions: blank follows the batch
 * rule, typed wins for that file. Without this the batch step would have no
 * way to give one file its own name.
 */
function RenameOverrides({
  stage, items, onChange,
}: {
  stage: StageConfig
  items: FlowItem[]
  onChange: (next: StageConfig) => void
}) {
  const mode = String(resolveParams(stage, null).mode ?? 'template')
  if (mode === 'keep') return null
  return (
    <div className="flowSpecTable" aria-label="Names for each file">
      {items.map((item) => {
        const value = stage.overrides[item.id]?.template
        const own = typeof value === 'string' && value.trim().length > 0
        return (
          <div key={item.id} className="flowSpecRow" data-custom={own ? 'true' : 'false'}>
            <span className="flowSpecFile" title={item.name}>
              {item.name}
            </span>
            <span className="flowSpecCol">
              <input
                className="input"
                value={own ? String(value) : ''}
                placeholder="follow the batch rule"
                aria-label={`Name for ${item.name}`}
                onChange={(e) => onChange(setOverride(stage, item.id, 'template', e.target.value))}
              />
            </span>
          </div>
        )
      })}
    </div>
  )
}

function DockedNote({ docked, isLast, stageIndex }: { docked: FlowItem[]; isLast: boolean; stageIndex: number }) {
  return (
    <p className="flowPickerNote">
      <Check size={14} />
      <span>
        Docked: {docked.length} file{docked.length === 1 ? '' : 's'} ready{' '}
        {isLast ? 'as final output.' : `for Stage ${stageIndex + 2}. `}
        Re-docking replaces them.
      </span>
    </p>
  )
}

/** The full per-file editor for the focused file only. */
function SingleFileEditor({
  stage, item, onChange,
}: {
  stage: StageConfig
  item: FlowItem
  onChange: (next: StageConfig) => void
}) {
  if (stage.op === 'split') return <SplitEditor stage={stage} item={item} onChange={onChange} />
  if (stage.op === 'compress') return <CompressEditor stage={stage} item={item} onChange={onChange} />
  if (stage.op === 'rename') return <RenameEditor stage={stage} item={item} onChange={onChange} />
  return <GenericEditor stage={stage} item={item} onChange={onChange} />
}

function SplitEditor({ stage, item, onChange }: { stage: StageConfig; item: FlowItem; onChange: (s: StageConfig) => void }) {
  const mode = String(resolveParams(stage, null).mode ?? 'every-page')
  if (mode !== 'ranges') {
    return (
      <div className="flowPickerNote">
        <span>
          Batch mode <strong>{mode === 'every-n' ? 'groups of N pages' : 'one file per page'}</strong> —
          same for every file. Switch to <strong>only these pages</strong> to pick pages per file.
        </span>
        <button type="button" className="flowLinkBtn" onClick={() => onChange(setDefault(stage, 'mode', 'ranges'))}>
          Choose pages per file
        </button>
      </div>
    )
  }
  const value = String(resolveParams(stage, item.id).ranges ?? '')
  return (
    <PagePicker item={item} value={value} onChange={(ranges) => onChange(setOverride(stage, item.id, 'ranges', ranges))} />
  )
}

function CompressEditor({ stage, item, onChange }: { stage: StageConfig; item: FlowItem; onChange: (s: StageConfig) => void }) {
  const levelSpec = paramsFor('compress').find((s) => s.key === 'level')!
  const params = resolveParams(stage, item.id)
  return (
    <div className="flowWorkField">
      <LevelMeter
        spec={levelSpec}
        value={params.level}
        onChange={(v) => onChange(setOverride(stage, item.id, 'level', v))}
      />
      <label className="flowParam">
        <span className="flowParamLabel">Try under (KB)</span>
        <input
          className="input" type="number" min={0}
          value={String(params.targetKb ?? 0)}
          onChange={(e) => onChange(setOverride(stage, item.id, 'targetKb', e.target.value))}
        />
      </label>
      <button type="button" className="flowLinkBtn" onClick={() => onChange(clearOverride(stage, item.id))}>
        Back to batch setting
      </button>
    </div>
  )
}

function RenameEditor({ stage, item, onChange }: { stage: StageConfig; item: FlowItem; onChange: (s: StageConfig) => void }) {
  const mode = String(resolveParams(stage, null).mode ?? 'template')
  if (mode === 'keep') return <div className="flowPickerNote">Names are left as they are.</div>
  const value = stage.overrides[item.id]?.template
  const own = typeof value === 'string' && value.trim().length > 0
  return (
    <label className="flowParam">
      <span className="flowParamLabel">Name for {item.name}</span>
      <input
        className="input" value={own ? String(value) : ''} placeholder="follow the batch rule"
        onChange={(e) => onChange(setOverride(stage, item.id, 'template', e.target.value))}
      />
    </label>
  )
}

function GenericEditor({ stage, item, onChange }: { stage: StageConfig; item: FlowItem; onChange: (s: StageConfig) => void }) {
  const specs = perFileParams(stage.op).filter((s) => !s.showWhen)
  if (specs.length === 0) return <p className="flowPickerNote">This step has no per-file settings.</p>
  const params = resolveParams(stage, item.id)
  return (
    <div className="flowWorkField">
      {specs.map((spec) => (
        <label key={spec.key} className="flowParam">
          <span className="flowParamLabel">{spec.label}</span>
          {spec.type === 'toggle' ? (
            <input
              type="checkbox" checked={params[spec.key] === true}
              onChange={(e) => onChange(setOverride(stage, item.id, spec.key, e.target.checked))}
            />
          ) : spec.type === 'select' ? (
            <select
              className="input" value={String(params[spec.key] ?? '')}
              onChange={(e) => onChange(setOverride(stage, item.id, spec.key, e.target.value))}
            >
              {spec.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : (
            <input
              className="input" type={spec.type === 'number' ? 'number' : 'text'}
              value={String(params[spec.key] ?? '')}
              placeholder={spec.placeholder}
              onChange={(e) => onChange(setOverride(stage, item.id, spec.key, e.target.value))}
            />
          )}
        </label>
      ))}
      <button type="button" className="flowLinkBtn" onClick={() => onChange(clearOverride(stage, item.id))}>
        Back to batch setting
      </button>
    </div>
  )
}
