import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, Info, LoaderCircle, Play, RotateCcw, Square } from 'lucide-react'
import { toast } from 'sonner'
import type { FlowItem, RunItem, StageRun } from '../../services/flowTypes'
import { getOp } from '../../services/operations'
import { download, formatBytes } from '../../services/fileHelpers'
import type { FlowRun } from '../../services/flowRunner'

/**
 * What a run looks like while it happens.
 *
 * The unit on screen is the file, not the step, because that is the unit the
 * work happens in. A batch of forty where three failed is not a failed run with
 * thirty-seven results discarded — it is thirty-seven finished files, three
 * clear errors, and a Retry button that only touches those three.
 */

export interface RunViewProps {
  run: FlowRun
  /** Live rows, kept outside the run so progress can stream without re-running. */
  liveRows: Record<number, RunItem[]>
  running: boolean
  onCancel: () => void
  onRetry: (stageIndex: number) => void
  /** Bring the files a "needs you" stage is waiting on into the workspace. */
  onOpenTool: (stageIndex: number, tool: string) => void
}

export function RunView({ run, liveRows, running, onCancel, onRetry, onOpenTool }: RunViewProps) {
  const overall = useMemo(() => {
    const done = run.history.filter((s) => s.status === 'done' || s.status === 'failed').length
    return run.stages.length === 0 ? 0 : done / run.stages.length
  }, [run.history, run.stages.length])

  const failures = run.history.flatMap((s) => s.items.filter((r) => r.status === 'failed'))
  const needsYou = run.history.flatMap((s) => s.items.filter((r) => r.status === 'needs-you'))

  const allRows = run.history.flatMap((s) => s.items)
  const totalCount = allRows.length
  const doneCount = allRows.filter((r) => r.status === 'done' || r.status === 'failed').length
  const failedCount = allRows.filter((r) => r.status === 'failed').length

  /**
   * What a screen reader hears while a run happens.
   *
   * A batch run is minutes long and reports itself only by a bar filling and a
   * number ticking. Without this the run is silent: someone who cannot see the
   * bar has no way of knowing whether anything is happening, whether it stalled,
   * or that it finished with three failures. Polite rather than assertive so it
   * does not interrupt, and only on real changes, not on every progress tick.
   */
  const announcement = running
    ? `Running. ${doneCount} of ${totalCount} files finished.`
    : failedCount > 0
      ? `Finished with ${failedCount} file${failedCount === 1 ? '' : 's'} that failed and ${run.outputs.length} ready.`
      : `Finished. ${run.outputs.length} file${run.outputs.length === 1 ? '' : 's'} ready.`

  return (
    <div className="flowRun">
      <div className="flowRunBar">
        {/* Visually hidden, announced when it changes. */}
        <p className="visually-hidden" role="status" aria-live="polite">{announcement}</p>
        <div
          className="flowRunProgress"
          role="progressbar"
          // Without the name and the bounds this reads as an unlabelled
          // "62" — a progressbar with no valuemin/valuemax is not a progressbar
          // to a screen reader, it is an orphan number.
          aria-label="Flow progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(overall * 100)}
          aria-valuetext={`${Math.round(overall * 100)}% — ${doneCount} of ${totalCount} files finished`}
        >
          <div className="flowRunProgressFill" style={{ width: `${overall * 100}%` }} />
        </div>
        {running ? (
          <button type="button" className="secondary" onClick={onCancel}>
            <Square size={14} /> Stop
          </button>
        ) : (
          <span className="flowRunCount">
            {run.outputs.length} file{run.outputs.length === 1 ? '' : 's'} ready
          </span>
        )}
      </div>

      {run.cancelled && (
        <p className="flowNote flowNoteWarn">
          <AlertTriangle size={13} /> Stopped. The files listed below were finished before it did.
        </p>
      )}

      {failures.length > 0 && (
        <div className="flowRunFailures">
          <p className="flowRunFailuresHead">
            <AlertTriangle size={14} /> {failures.length} file{failures.length === 1 ? '' : 's'} did not
            finish. The other {run.outputs.length} did.
          </p>
          <ul className="flowRunFailureList">
            {failures.slice(0, 6).map((row) => (
              <li key={`${row.id}-${row.error}`}>
                <strong>{row.name}</strong> — {row.error}
              </li>
            ))}
          </ul>
          {failures.length > 1 && (
            <button
              type="button"
              className="secondary"
              onClick={() => onRetry(firstFailingStage(run))}
            >
              <RotateCcw size={14} /> Retry the {failures.length} that failed
            </button>
          )}
        </div>
      )}

      {needsYou.length > 0 && (
        <div className="flowRunHandoff">
          <p className="flowRunFailuresHead">
            <Info size={14} /> {needsYou.length} step{needsYou.length === 1 ? ' needs' : 's need'} a
            decision only you can make, so the flow stopped rather than guess.
          </p>
          {/* The button lives on the step below, which knows which operation it
              is. Naming the wrong tool here — it used to say "Edit" whatever
              had parked — sends the user somewhere they do not need to be. */}
        </div>
      )}

      <ol className="flowStages">
        {run.stages.map((stage, index) => (
          <StagePanel
            key={`${stage.op}-${index}`}
            op={stage.op}
            index={index}
            stageRun={run.history[index]}
            rows={liveRows[index] ?? run.history[index]?.items ?? []}
            running={running && run.stageIndex === index && !run.history[index]}
            onRetry={() => onRetry(index)}
            onHandoff={() => onOpenTool(index, getOp(stage.op).toolId ?? '')}
          />
        ))}
      </ol>

      {run.outputs.length > 0 && <OutputList items={run.outputs} />}
    </div>
  )
}

function firstFailingStage(run: FlowRun): number {
  const at = run.history.findIndex((s) => s.items.some((r) => r.status === 'failed'))
  return at === -1 ? 0 : at
}

function StagePanel({
  op, index, stageRun, rows, running, onRetry, onHandoff,
}: {
  op: StageRun['op']
  index: number
  stageRun?: StageRun
  rows: RunItem[]
  running: boolean
  onRetry: () => void
  onHandoff: () => void
}) {
  const descriptor = getOp(op)
  const failed = rows.filter((r) => r.status === 'failed').length
  const done = rows.filter((r) => r.status === 'done').length
  const needsYouHere = rows.filter((r) => r.status === 'needs-you').length

  return (
    <li className="flowStage" data-status={stageRun?.status ?? (running ? 'running' : 'pending')}>
      <div className="flowStageHead">
        <span className="flowStageNum">{index + 1}</span>
        <span className="flowStageTitle">
          {descriptor.label}
          {descriptor.interactive && <span className="flowStageTag">needs you</span>}
        </span>
        <StageBadge status={stageRun?.status} running={running} />
        <span className="flowStageCount">
          {done} of {rows.length}
        </span>
      </div>

      {rows.length > 0 && (
        <ul className="flowRunRows">
          {rows.map((row) => (
            <RunRow key={row.id} row={row} />
          ))}
        </ul>
      )}

      {needsYouHere > 0 && (
        <button type="button" className="primary flowStageHandoff" onClick={onHandoff}>
          Open the {descriptor.label} tool
        </button>
      )}

      {failed > 0 && !running && (
        <button type="button" className="secondary flowStageRetry" onClick={onRetry}>
          <RotateCcw size={14} /> Retry {failed} failed file{failed === 1 ? '' : 's'}
        </button>
      )}
    </li>
  )
}

function RunRow({ row }: { row: RunItem }) {
  const saved =
    row.sizeIn !== undefined && row.sizeOut !== undefined && row.sizeOut < row.sizeIn
      ? formatBytes(row.sizeIn - row.sizeOut)
      : null

  return (
    <li className="flowRunRow" data-status={row.status}>
      <span className="flowRunRowIcon">
        <RowIcon status={row.status} />
        <span className="visually-hidden">{STATUS_WORD[row.status]}</span>
      </span>
      <span className="flowRunRowName" title={row.name}>{row.name}</span>
      {row.status === 'running' && (
        <span className="flowRunRowBar">
          <span style={{ width: `${row.progress * 100}%` }} />
        </span>
      )}
      {row.status === 'done' && row.sizeIn !== undefined && row.sizeOut !== undefined && row.sizeOut > row.sizeIn && (
        <span className="flowRunRowSize flowRunRowGrew">+{formatBytes(row.sizeOut - row.sizeIn)}</span>
      )}
      {row.status === 'done' && (
        <span className="flowRunRowSize">
          {formatBytes(row.sizeOut ?? 0)}
          {saved && <em> −{saved}</em>}
        </span>
      )}
      {row.status === 'failed' && <span className="flowRunRowError">{row.error}</span>}
      {row.warnings?.length ? (
        <span className="flowRunRowWarn" title={row.warnings.join(' ')}>
          <AlertTriangle size={12} />
        </span>
      ) : null}
    </li>
  )
}

/**
 * The status, in words.
 *
 * Every row's state was carried by an icon and a `data-status` attribute, which
 * is two things a screen reader cannot see and a person who cannot separate the
 * icon colours cannot read either. This is the third thing: the same state,
 * stated.
 */
const STATUS_WORD: Record<RunItem['status'], string> = {
  pending: 'Waiting',
  running: 'Working',
  done: 'Done',
  failed: 'Failed',
  'needs-you': 'Needs you',
  cancelled: 'Stopped',
  skipped: 'Skipped',
}

function RowIcon({ status }: { status: RunItem['status'] }) {
  switch (status) {
    case 'running': return <LoaderCircle size={14} className="spin" />
    case 'done': return <CheckCircle2 size={14} className="flowBadgeOk" />
    case 'failed': return <AlertTriangle size={14} className="flowBadgeBad" />
    case 'needs-you': return <Info size={14} />
    case 'cancelled': return <Square size={12} />
    default: return <Play size={12} className="flowBadgeMuted" />
  }
}

function StageBadge({ status, running }: { status?: StageRun['status']; running: boolean }) {
  const word = running ? 'Working' : (STATUS_WORD[(status ?? 'pending') as RunItem['status']] ?? 'Waiting')
  return (
    <span className="flowStageBadgeIcon">
      {running || status === 'running'
        ? <LoaderCircle size={15} className="spin" />
        : status === 'done'
          ? <CheckCircle2 size={15} className="flowBadgeOk" />
          : status === 'failed'
            ? <AlertTriangle size={15} className="flowBadgeBad" />
            : status === 'cancelled'
              ? <Square size={13} />
              : <span className="flowBadgeMuted">waiting</span>}
      <span className="visually-hidden">{word}</span>
    </span>
  )
}

function OutputList({ items }: { items: FlowItem[] }) {
  const [zipping, setZipping] = useState(false)
  const saved = useRef(false)

  const save = async () => {
    const out = items.find((i) => i.type === 'application/zip')
    if (out) {
      await download(out.name, out.bytes, out.type)
      toast.success(`${out.name} downloaded.`)
      return
    }
    if (items.length === 1) {
      await download(items[0].name, items[0].bytes, items[0].type)
      toast.success(`${items[0].name} downloaded.`)
      return
    }
    // Several separate files: offer them together rather than one dialog per
    // file, which is unusable past about three.
    setZipping(true)
    try {
      const { buildZip } = await import('../../services/fileHelpers')
      const zip = await buildZip(items.map((i) => ({ name: i.name, bytes: i.bytes })))
      await download('flow-results.zip', zip, 'application/zip')
      toast.success(`${items.length} files, zipped.`)
    } catch {
      toast.error('Could not make the zip. Try downloading them one at a time.')
    } finally {
      setZipping(false)
    }
  }

  useEffect(() => {
    saved.current = false
  }, [items])

  return (
    <div className="flowOutputs">
      <div className="flowOutputsHead">
        <h3 className="flowOutputsTitle">
          {items.length} finished file{items.length === 1 ? '' : 's'}
        </h3>
        <button type="button" className="primary" onClick={() => void save()} disabled={zipping}>
          {zipping ? <LoaderCircle size={15} className="spin" /> : <Download size={15} />}
          {items.length === 1 ? 'Download' : 'Download all as a zip'}
        </button>
      </div>
      <ul className="flowOutputList">
        {items.slice(0, 50).map((item) => (
          <li key={item.id} className="flowOutputItem">
            <span className="flowOutputName">{item.name}</span>
            <span className="flowOutputSize">
              {item.pages}p · {formatBytes(item.bytes.byteLength)}
            </span>
            <button
              type="button"
              className="flowIconBtn"
              onClick={() => void download(item.name, item.bytes, item.type)}
              aria-label={`Download ${item.name}`}
            >
              <Download size={14} />
            </button>
          </li>
        ))}
        {items.length > 50 && <li className="flowOutputMore">and {items.length - 50} more</li>}
      </ul>
    </div>
  )
}
