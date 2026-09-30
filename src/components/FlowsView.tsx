import { useScrollResetOn } from '../hooks/useRoute'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Copy, Play, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { usePdfStore } from '../store'
import { Upload } from '../components/Upload'
import { formatBytes } from '../services/fileHelpers'
import { getOp } from '../services/operations'
import {
  makeStage, needsNoInput, relocateStage, scanDefaultsFor, startArtifactFor,
  unanswerableParams, type ArtifactKind,
} from '../services/flowGraph'
import {
  itemsFromOutputs, itemsFromPdfFiles, pdfFileFromItem,
  type FlowItem, type RunItem, type StageConfig,
} from '../services/flowTypes'
import { retryFailed, runFlow, type FlowRun } from '../services/flowRunner'
import {
  asTemplate, loadFlows, makeFlow, removeFlow, upsertFlow, type UserFlow,
} from '../services/flowStore'
import { nearestLegalSlot, FlowCanvas } from './flows/FlowCanvas'
import { StageInspector } from './flows/StageInspector'
import { RunView } from './flows/RunView'
import type { PdfFile, ProcessedOutput } from '../types'

/**
 * The flow page.
 *
 * Two halves, and the seam between them is the point. *Designing* is a chain of
 * operations with a batch setting and, per step, a place to make individual
 * decisions. *Running* is that chain executed over a whole batch at once, where
 * the unit of progress and the unit of failure are both the file.
 *
 * There are deliberately no ready-made flows. The sequence belongs to whoever
 * knows the job, and a template that saves a file's per-file answers is a
 * template that will be wrong the next time it is opened.
 */

type Mode = 'list' | 'build' | 'run'

export function FlowsView() {
  const workspace = usePdfStore((s) => s.files)
  const addFiles = usePdfStore((s) => s.add)
  const resetWorkspace = usePdfStore((s) => s.reset)
  const navigateTool = usePdfStore((s) => s.navigateTool)
  const setFlowResume = usePdfStore((s) => s.setFlowResume)
  const setScanDefaults = usePdfStore((s) => s.setScanDefaults)

  const [flows, setFlows] = useState<UserFlow[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('list')

  // List, builder and run screen are all the same URL, so switching between
  // them is component state and no router can see it happen. Moving from the
  // run screen — which grows tall as files report in — back to the list
  // otherwise leaves the list starting wherever the run had scrolled to.
  useScrollResetOn(mode)
  const [inspectorIndex, setInspectorIndex] = useState<number | null>(null)

  const [items, setItems] = useState<FlowItem[]>([])
  const [run, setRun] = useState<FlowRun | null>(null)
  const [liveRows, setLiveRows] = useState<Record<number, RunItem[]>>({})
  const [running, setRunning] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    setFlows(loadFlows())
  }, [])

  const active = useMemo(() => flows.find((f) => f.id === activeId) ?? null, [flows, activeId])

  // A flow that opens with a Scan step takes no files — its documents do not
  // exist until someone photographs them. Deriving the start kind from the
  // stages as well as the workspace is what lets that chain type-check at all.
  const start: ArtifactKind = useMemo(
    () => startArtifactFor(active?.stages ?? [], items),
    [active, items]
  )

  const producesOwnFiles = useMemo(
    () => (active ? needsNoInput(active.stages) : false),
    [active]
  )

  /* ── The workspace becomes the flow's input ────────────────────────── */

  const useWorkspace = useCallback(async (files: PdfFile[]) => {
    try {
      setItems(await itemsFromPdfFiles(files))
    } catch {
      toast.error('Could not read those files.')
    }
  }, [])

  useEffect(() => {
    if (mode === 'build' || mode === 'run') void useWorkspace(workspace)
  }, [workspace, mode, useWorkspace])

  // The shared Upload widget writes straight to the store; the effect above
  // picks the new files up. Nothing else is needed here, and duplicating that
  // path would risk the flow running on a different set than the workspace.
  void addFiles

  /* ── Designing ─────────────────────────────────────────────────────── */

  const createFlow = () => {
    const flow = makeFlow([], 'My flow')
    setFlows(upsertFlow(flows, flow))
    setActiveId(flow.id)
    setInspectorIndex(null)
    setMode('build')
  }

  const openFlow = (flow: UserFlow) => {
    setActiveId(flow.id)
    setInspectorIndex(null)
    setMode('build')
  }

  const duplicateFlow = (flow: UserFlow) => {
    const copy = asTemplate(flow)
    setFlows(upsertFlow(flows, copy))
    setActiveId(copy.id)
    setInspectorIndex(null)
    setMode('build')
    toast.success('Copied. The copy has the rules but none of the old per-file answers.')
  }

  const deleteFlow = (flow: UserFlow) => {
    setFlows(removeFlow(flows, flow.id))
    if (activeId === flow.id) {
      setActiveId(null)
      setMode('list')
    }
  }

  const patch = (next: UserFlow) => setFlows(upsertFlow(flows, next))

  const insertStage = (op: ReturnType<typeof getOp>['id'], at: number) => {
    if (!active) return
    const stages = [...active.stages]
    stages.splice(at, 0, makeStage(op))
    patch({ ...active, stages })
    setInspectorIndex(at)
  }

  const moveStage = (from: number, to: number) => {
    if (!active) return
    const moved = relocateStage(active.stages, from, to)
    patch({ ...active, stages: moved.stages })
    setInspectorIndex((i) => (i === null ? null : moved.landedAt))
  }

  const removeStage = (index: number) => {
    if (!active) return
    patch({ ...active, stages: active.stages.filter((_, i) => i !== index) })
    setInspectorIndex(null)
  }

  const updateStage = (index: number, stage: StageConfig) => {
    if (!active) return
    patch({ ...active, stages: active.stages.map((s, i) => (i === index ? stage : s)) })
  }

  /* ── Running ───────────────────────────────────────────────────────── */

  /**
   * Why the Run button is unavailable, or null when it is not.
   *
   * Returned as a sentence rather than a boolean so the button can say what is
   * missing. A disabled Run with no explanation is the single most common way
   * a builder loses someone: they cannot tell a disabled-by-design control from
   * a bug.
   */
  const blockingProblem = useMemo((): string | null => {
    if (!active) return null
    if (active.stages.length === 0) return 'Add at least one step.'
    if (items.length === 0 && !needsNoInput(active.stages)) {
      return 'Add at least one file to run this flow on.'
    }

    // Structural problems are already shown on the canvas, beside the step they
    // belong to. Repeating them here printed the same sentence twice, so only
    // what the canvas cannot know — an unanswered setting — is reported below.
    for (const [index, stage] of active.stages.entries()) {
      const missing = unanswerableParams(stage, index === 0)
      if (missing.length > 0) {
        return `Step ${index + 1} still needs ${missing.map((m) => m.label.toLowerCase()).join(', ')}.`
      }
    }
    return null
  }, [active, items.length])

  const startRun = async () => {
    if (!active || blockingProblem) {
      if (blockingProblem) toast.error(blockingProblem)
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setRunning(true)
    setLiveRows({})
    setRun(null)
    setMode('run')

    const hooks = {
      onStageEnd: (stageRun: { index: number; items: RunItem[] }) => {
        setLiveRows((prev) => ({ ...prev, [stageRun.index]: stageRun.items }))
      },
      onItem: (index: number, row: RunItem) => {
        setLiveRows((prev) => {
          const rows = prev[index] ?? []
          const at = rows.findIndex((r) => r.id === row.id)
          const next = at === -1 ? [...rows, row] : rows.map((r) => (r.id === row.id ? row : r))
          return { ...prev, [index]: next }
        })
      },
    }

    try {
      const finished = await runFlow(active.stages, items, { hooks, signal: controller.signal })
      setRun(finished)
      if (finished.outputs.length > 0) {
        toast.success(
          `${finished.outputs.length} file${finished.outputs.length === 1 ? '' : 's'} ready.`
        )
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The flow could not run.')
      setMode('build')
    } finally {
      setRunning(false)
      abortRef.current = null
    }
  }

  /** Run a set of stages over a set of items, wiring the same progress hooks. */
  const startFlow = useCallback(async (stages: StageConfig[], input: FlowItem[]) => {
    const controller = new AbortController()
    abortRef.current = controller
    setRunning(true)
    setLiveRows({})
    const hooks = {
      onStageEnd: (stageRun: { index: number; items: RunItem[] }) => {
        setLiveRows((prev) => ({ ...prev, [stageRun.index]: stageRun.items }))
      },
      onItem: (index: number, row: RunItem) => {
        setLiveRows((prev) => {
          const rows = prev[index] ?? []
          const at = rows.findIndex((r) => r.id === row.id)
          const next = at === -1 ? [...rows, row] : rows.map((r) => (r.id === row.id ? row : r))
          return { ...prev, [index]: next }
        })
      },
    }
    try {
      const finished = await runFlow(stages, input, { hooks, signal: controller.signal })
      setRun(finished)
      toast.success(`${finished.outputs.length} file${finished.outputs.length === 1 ? '' : 's'} ready.`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The flow could not run.')
    } finally {
      setRunning(false)
      abortRef.current = null
    }
  }, [])

  const cancelRun = () => {
    abortRef.current?.abort()
    toast.info('Stopping. Finished files are kept.')
  }

  const retry = async (stageIndex: number) => {
    if (!run || !active) return
    setRunning(true)
    try {
      const retried = await retryFailed(run, stageIndex)
      setRun(retried)
      toast.success(`${retried.outputs.length} files ready.`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not retry.')
    } finally {
      setRunning(false)
    }
  }

  /**
   * Carry the files a "needs you" stage is waiting on into the real tool.
   *
   * The whole set goes across, not just the first: a Merge stage fed by
   * "compress every file" needs every compressed file, and quietly carrying only
   * one would operate on the wrong document.
   */
  const openTool = async (stageIndex: number, tool: string) => {
    if (!run || !active || !tool) return
    const stage = run.history[stageIndex]
    const incoming = run.stageInputs[stageIndex] ?? []

    // A Scan step is a hand-off with nothing to carry: its files do not exist
    // yet. What must survive the trip is the *rest of the flow*, so the scanner
    // can offer to carry on rather than dumping the user at a zip download.
    if (run.stages[stageIndex].op === 'scan') {
      // Carry the step's own settings across, so the scanner honours the size
      // and filter the user chose rather than its hardcoded defaults.
      setScanDefaults(scanDefaultsFor(run.stages[stageIndex]))
      setFlowResume({
        remaining: run.stages.slice(stageIndex + 1),
        label: active.name,
      })
      navigateTool(tool as never)
      toast.info('Capture your pages, then come back here to finish the flow.')
      return
    }

    if (incoming.length === 0) {
      toast.error('There is nothing to carry into that tool.')
      return
    }
    const carried: PdfFile[] = []
    for (const item of incoming) carried.push(await pdfFileFromItem(item))
    resetWorkspace()
    addFiles(carried)
    navigateTool(tool as never)
    toast.info(
      `Brought ${carried.length} file${carried.length === 1 ? '' : 's'} into the tool. ` +
        `Finish the step there, then start the flow again from the same point.`
    )
    void stage
  }

  /**
   * Picked up the documents the scanner produced and finish the flow with them.
   *
   * The scanner works on its own staged documents, so the results arrive here
   * rather than in the workspace. They become the input to whatever the flow
   * said came next, which is the whole point of remembering it.
   */
  useEffect(() => {
    const resume = (event: Event) => {
      const outputs = (event as CustomEvent<ProcessedOutput[]>).detail ?? []
      const pending = usePdfStore.getState().flowResume
      if (!pending || outputs.length === 0 || !active) return
      setFlowResume(null)
      setItems([])
      void itemsFromOutputs(outputs).then((carried) => {
        setItems(carried)
        setMode('run')
        setRun(null)
        setLiveRows({})
        toast.success(`${carried.length} scanned document${carried.length === 1 ? '' : 's'} — running the rest of the flow.`)
        void startFlow(pending.remaining, carried)
      })
    }
    window.addEventListener('slicepdf:flow-resume', resume)
    return () => window.removeEventListener('slicepdf:flow-resume', resume)
    // Re-binds when the active flow or the resume target changes, both of which
    // are exactly when the listener below would otherwise go stale.
  }, [active])

  /* ── Render ────────────────────────────────────────────────────────── */

  if (mode === 'list') {
    return (
      <div className="flowsView">
        <div className="flowsInner">
          <h2 className="flowsTitle">Your flows</h2>
          <p className="flowsSub">
            A flow is a sequence of steps <em>you</em> choose, run over a whole batch of files at once.
            Every step can be set for the batch, or opened up and decided per file. Everything happens
            in this browser.
          </p>

          <div className="flowActions">
            <button className="primary" onClick={createFlow}>
              <Plus size={16} /> New flow
            </button>
          </div>

          {flows.length === 0 ? (
            <div className="flowEmpty">
              <h3>No flows yet</h3>
              <p>
                Start one, then drag in the steps you want in the order you want them. Set each step for
                the whole batch, or open it and decide for individual files.
              </p>
              <button className="primary" onClick={createFlow}>
                <Plus size={16} /> Build your first flow
              </button>
            </div>
          ) : (
            <ul className="flowList">
              {flows.map((flow) => (
                <li key={flow.id} className="flowListItem">
                  <button className="flowListOpen" onClick={() => openFlow(flow)}>
                    <span className="flowListName">{flow.name}</span>
                    <span className="flowListChain">
                      {flow.stages.length === 0
                        ? 'No steps yet'
                        : flow.stages.map((s) => getOp(s.op).label).join(' → ')}
                    </span>
                  </button>
                  <button
                    className="flowIconBtn"
                    onClick={() => duplicateFlow(flow)}
                    aria-label={`Copy ${flow.name}`}
                    title="Copy the rules, without the old per-file answers"
                  >
                    <Copy size={15} />
                  </button>
                  <button
                    className="flowIconBtn"
                    onClick={() => deleteFlow(flow)}
                    aria-label={`Delete ${flow.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    )
  }

  if (!active) {
    return (
      <div className="flowsView">
        <div className="flowsInner">
          <p className="flowsSub">That flow no longer exists.</p>
          <button className="secondary" onClick={() => setMode('list')}>← All flows</button>
        </div>
      </div>
    )
  }

  if (mode === 'run') {
    return (
      <div className="flowsView">
        <div className="flowsInner flowsInnerWide">
          <button
            className="secondary flowsBack"
            onClick={() => { abortRef.current?.abort(); setMode('build') }}
          >
            <ArrowLeft size={15} /> Edit flow
          </button>
          <h2 className="flowsTitle">{active.name}</h2>
          <p className="flowsSub">
            Every file runs through every step. One that fails is reported on its own row and the rest
            carry on.
          </p>

          {!run && running && (
            <p className="flowNote">
              Starting…
            </p>
          )}

          {run && (
            <RunView
              run={run}
              liveRows={liveRows}
              running={running}
              onCancel={cancelRun}
              onRetry={(i) => void retry(i)}
              onOpenTool={(i, tool) => void openTool(i, tool)}
            />
          )}

          {!run && !running && (
            <button className="secondary" onClick={() => setMode('build')}>← Back to the builder</button>
          )}
        </div>
      </div>
    )
  }

  /* Build mode */
  return (
    <div className="flowsView">
      <div className="flowsInner flowsInnerWide">
        <button className="secondary flowsBack" onClick={() => setMode('list')}>
          <ArrowLeft size={15} /> All flows
        </button>

        <input
          className="input flowNameInput"
          value={active.name}
          onChange={(e) => patch({ ...active, name: e.target.value })}
          aria-label="Flow name"
          placeholder="Name this flow"
        />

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
                <button className="secondary" onClick={() => setItems([])}>Clear files</button>
              </div>
            </>
          )}
        </section>

        {/* The palette is never gated behind having files. Gating it meant a
            flow that begins by scanning could never be built, since choosing
            Scan is what removes the need for files in the first place. Blocked
            operations already carry the reason, so an empty workspace is not a
            reason to hide the menu. */}
        <FlowCanvas
            stages={active.stages}
            items={items}
            start={start}
            inspectorIndex={inspectorIndex}
            onInsert={(op, at) => insertStage(op, at)}
            onMove={moveStage}
            onRemove={removeStage}
            onUpdate={updateStage}
            onOpenInspector={(i) => setInspectorIndex(inspectorIndex === i ? null : i)}
          inspector={
            inspectorIndex !== null && active.stages[inspectorIndex] ? (
              <li className="flowInspectorSlot">
                <StageInspector
                  stage={active.stages[inspectorIndex]}
                  items={items}
                  onChange={(next) => updateStage(inspectorIndex, next)}
                  onClose={() => setInspectorIndex(null)}
                />
              </li>
            ) : null
          }
        />

        {items.length === 0 && !producesOwnFiles && (
          <p className={active.stages.length > 0 ? 'flowNote flowNoteWarn' : 'flowNote'}>
            {active.stages.length > 0
              ? 'This flow has nothing to run on. Add files, or make the first step a Scan so the documents come from the scanner instead.'
              : 'Add files to run on — or drag in a Scan first, which needs none, because it creates its own documents from the camera.'}
          </p>
        )}

        <div className="flowActions">
          <button
            className="primary"
            onClick={() => void startRun()}
            disabled={running || !!blockingProblem}
            title={blockingProblem ?? undefined}
          >
            <Play size={16} /> Run on {items.length} file{items.length === 1 ? '' : 's'}
          </button>
        </div>

        {blockingProblem && active.stages.length > 0 && (
          <p className="flowNote flowNoteWarn">{blockingProblem}</p>
        )}
      </div>
    </div>
  )
}

/** Exposed for the e2e suite, which drives the builder without a browser store. */
export { nearestLegalSlot }
