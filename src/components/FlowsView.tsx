import { useScrollResetOn } from '../hooks/useRoute'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Copy, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { usePdfStore } from '../store'
import { getOp } from '../services/operations'
import {
  makeStage, needsNoInput, relocateStage, scanDefaultsFor, startArtifactFor,
  unanswerableParams, type ArtifactKind,
} from '../services/flowGraph'
import {
  itemsFromPdfFiles, pdfFileFromItem,
  type FlowItem, type RunItem, type StageConfig,
} from '../services/flowTypes'
import { retryFailed, runFlow, type FlowRun } from '../services/flowRunner'
import {
  asTemplate, loadFlows, makeFlow, removeFlow, upsertFlow, type UserFlow,
} from '../services/flowStore'
import { FLOW_PRESETS, instantiatePreset } from '../services/flowPresets'
import { nearestLegalSlot } from '../services/flowGraph'
import { FlowWizard } from './flows/FlowWizard'
import { RunView } from './flows/RunView'
import { dockScanDocs, type DockOutputs } from '../services/flowDock'
import type { PdfFile, ProcessedOutput } from '../types'

/**
 * The flow page.
 *
 * Two halves, and the seam between them is the point. *Designing* is a chain of
 * operations with a batch setting and, per step, a place to make individual
 * decisions. *Running* is that chain executed over a whole batch at once, where
 * the unit of progress and the unit of failure are both the file.
 *
 * Ready-made flows cover the repeated errands; everything else is composed by
 * hand. A preset carries only batch rules — per-file answers are keyed by item
 * ids that mean nothing tomorrow, so a template that saved them would be wrong
 * the next time it is opened.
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

  const [buildStep, setBuildStep] = useState(0)
  // Every wizard step starts at the top: files, each stage and the final
  // review are all the same URL, so no router can do it.
  useScrollResetOn(buildStep)

  const [items, setItems] = useState<FlowItem[]>([])
  const [run, setRun] = useState<FlowRun | null>(null)
  const [liveRows, setLiveRows] = useState<Record<number, RunItem[]>>({})
  const [running, setRunning] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  /* Per-stage "worked and done" marks, so Back/Next never loses them. */
  const [doneMarks, setDoneMarks] = useState<Record<number, Record<string, true>>>({})

  /* ── Stage-by-stage docks ────────────────────────────────────────
     docks[i] = outputs of stage i after docking. Inputs of stage 0 are the
     uploaded files; inputs of stage i>0 are docks[i-1]. Absent key = not
     docked yet. Cleared whenever the flow shape or its inputs change, since
     docked bytes belong to a previous configuration. */
  const [docks, setDocks] = useState<DockOutputs>({})

  useEffect(() => {
    setFlows(loadFlows())
  }, [])

  const active = useMemo(() => flows.find((f) => f.id === activeId) ?? null, [flows, activeId])
  const inputKey = items.map((i) => i.id).join(',')

  // New input files invalidate every dock, which was built on the old ones.
  // Stage edits are handled surgically by dropDocksFrom instead.
  useEffect(() => {
    setDocks({})
    setDoneMarks({})
  }, [inputKey])

  useEffect(() => {
    setBuildStep(0)
  }, [activeId])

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
    setBuildStep(0)
    setMode('build')
  }

  const openFlow = (flow: UserFlow) => {
    setActiveId(flow.id)
    setBuildStep(0)
    setMode('build')
  }

  /**
   * Start from a ready-made flow: a saved copy with the preset's rules and
   * none of its per-file answers, opened straight in the builder.
   */
  const usePreset = (presetId: string) => {
    const found = FLOW_PRESETS.find((p) => p.id === presetId)
    if (!found) return
    const flow = instantiatePreset(found)
    setFlows(upsertFlow(flows, flow))
    setActiveId(flow.id)
    setBuildStep(0)
    setMode('build')
    toast.success(`"${found.name}" is ready — add files and run it.`)
  }

  const duplicateFlow = (flow: UserFlow) => {
    const copy = asTemplate(flow)
    setFlows(upsertFlow(flows, copy))
    setActiveId(copy.id)
    setBuildStep(0)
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

  const dropDocksFrom = (index: number) => {
    setDocks((prev) => {
      const next: DockOutputs = {}
      for (const [key, value] of Object.entries(prev)) {
        if (Number(key) < index) next[Number(key)] = value
      }
      return next
    })
    setDoneMarks((prev) => {
      const next: Record<number, Record<string, true>> = {}
      for (const [key, value] of Object.entries(prev)) {
        if (Number(key) < index) next[Number(key)] = value
      }
      return next
    })
  }

  const insertStage = (op: ReturnType<typeof getOp>['id'], at: number) => {
    if (!active) return
    const stages = [...active.stages]
    stages.splice(at, 0, makeStage(op))
    patch({ ...active, stages })
    dropDocksFrom(at)
    // Land on the new stage: after each operation, go to the next stage.
    setBuildStep(at + 1)
  }

  const moveStage = (from: number, to: number) => {
    if (!active) return
    const moved = relocateStage(active.stages, from, to)
    patch({ ...active, stages: moved.stages })
    setDocks({})
    setDoneMarks({})
    // Follow the moved stage so Back/Next still make sense.
    setBuildStep(moved.landedAt + 1)
  }

  const removeStage = (index: number) => {
    if (!active) return
    patch({ ...active, stages: active.stages.filter((_, i) => i !== index) })
    dropDocksFrom(index)
    setBuildStep((s) => Math.max(0, Math.min(s, active.stages.length)))
  }

  const updateStage = (index: number, stage: StageConfig) => {
    if (!active) return
    patch({ ...active, stages: active.stages.map((s, i) => (i === index ? stage : s)) })
    // New settings invalidate this dock and everything downstream, which was
    // built on the old ones. Earlier docks are untouched.
    dropDocksFrom(index)
  }

  const handleDock = (stageIndex: number, outputs: FlowItem[]) => {
    setDocks((prev) => {
      const next: DockOutputs = {}
      for (const [key, value] of Object.entries(prev)) {
        if (Number(key) < stageIndex) next[Number(key)] = value
      }
      next[stageIndex] = outputs
      return next
    })
    if (!active) return
    // After each operation, go to the next stage — or the final review.
    setBuildStep(stageIndex + 2)
    if (stageIndex < active.stages.length - 1) {
      toast.success(
        `${outputs.length} file${outputs.length === 1 ? '' : 's'} docked to Stage ${stageIndex + 2}.`
      )
    } else {
      toast.success(
        `${outputs.length} final file${outputs.length === 1 ? '' : 's'} docked — ready to download.`
      )
    }
  }

  const openScannerForStage = (stageIndex: number) => {
    if (!active) return
    setScanDefaults(scanDefaultsFor(active.stages[stageIndex]))
    setFlowResume({
      remaining: active.stages.slice(stageIndex + 1),
      label: active.name,
      atStage: stageIndex,
    })
    navigateTool('batchScan')
    toast.info('Capture your pages — every staged document docks to the next stage.')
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

  const cancelRun = () => {
    abortRef.current?.abort()
    toast.info('Stopping. Finished files are kept.')
  }

  const retry = async (stageIndex: number) => {
    if (!run || !active) return
    setRunning(true)
    // Drop the stale rows for every stage being re-run so progress replays
    // from scratch instead of sitting on the old failure.
    setLiveRows((prev) => {
      const next = { ...prev }
      for (let i = stageIndex; i < active.stages.length; i++) delete next[i]
      return next
    })
    // The retry re-runs a slice starting at 0 internally; shift its progress
    // back onto the full chain.
    const hooks = {
      onStageEnd: (stageRun: { index: number; items: RunItem[] }) => {
        setLiveRows((prev) => ({ ...prev, [stageIndex + stageRun.index]: stageRun.items }))
      },
      onItem: (index: number, row: RunItem) => {
        setLiveRows((prev) => {
          const key = stageIndex + index
          const rows = prev[key] ?? []
          const at = rows.findIndex((r) => r.id === row.id)
          const next = at === -1 ? [...rows, row] : rows.map((r) => (r.id === row.id ? row : r))
          return { ...prev, [key]: next }
        })
      },
    }
    try {
      // Pass the builder's live stages so a fix made since the failure (a
      // longer password, a corrected range) is what actually runs. Without
      // this the retry re-ran the stale snapshot and failed identically.
      const retried = await retryFailed(run, stageIndex, { hooks }, {}, active.stages)
      setRun(retried)
      const stillFailing = retried.history
        .slice(stageIndex)
        .flatMap((h) => h.items)
        .filter((r) => r.status === 'failed')
      if (stillFailing.length > 0) {
        const first = stillFailing[0]
        toast.error(
          `${stillFailing.length} file${stillFailing.length === 1 ? '' : 's'} still failing.` +
          (first.error ? ` ${first.error}` : '')
        )
      } else {
        toast.success(`${retried.outputs.length} file${retried.outputs.length === 1 ? '' : 's'} ready.`)
      }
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
        atStage: stageIndex,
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
   * Dock the scanner's documents into the flow instead of auto-running.
   *
   * The scanner works on its own staged documents, so the results arrive here
   * rather than in the workspace. Every staged document docks — never just
   * the first — as the inputs of the stage after Scan, where the user works
   * them one by one before docking onward. Auto-running the rest would skip
   * that per-file work entirely.
   */
  useEffect(() => {
    const resume = (event: Event) => {
      const outputs = (event as CustomEvent<ProcessedOutput[]>).detail ?? []
      const pending = usePdfStore.getState().flowResume
      if (!pending || outputs.length === 0 || !active) return
      const atStage = pending.atStage ?? 0
      setFlowResume(null)
      void dockScanDocs(outputs).then((carried) => {
        setDocks((prev) => {
          const next: DockOutputs = {}
          for (const [key, value] of Object.entries(prev)) {
            if (Number(key) < atStage) next[Number(key)] = value
          }
          next[atStage] = carried
          return next
        })
        // Land on the stage after the scan so its docked documents can be
        // worked one by one; the last step lands on the final review.
        setBuildStep(atStage + 2)
        setMode('build')
        toast.success(
          `${carried.length} scanned document${carried.length === 1 ? '' : 's'} docked` +
          (active.stages.length > atStage + 1 ? ` to Stage ${atStage + 2} — work them one by one.` : '.')
        )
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
                Start one, then add the steps you want in the order you want them. Work each step
                one file at a time, dock it into the next, and step back whenever you need to.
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

          <section className="flowPresets" aria-label="Ready-made flows">
            <h3 className="flowPresetsTitle">Start from a ready-made flow</h3>
            <p className="flowsSub">
              The errands people repeat most. Using one saves a copy into your flows —
              change anything afterwards without affecting the original.
            </p>
            <ul className="flowPresetList">
              {FLOW_PRESETS.map((preset) => (
                <li key={preset.id} className="flowPresetItem">
                  <button
                    type="button"
                    className="flowPresetOpen"
                    onClick={() => usePreset(preset.id)}
                    aria-label={`Use the ${preset.name} flow`}
                  >
                    <span className="flowPresetName">{preset.name}</span>
                    <span className="flowPresetChain">
                      {preset.stages.map((s) => getOp(s.op).label).join(' → ')}
                    </span>
                    <span className="flowPresetDesc">{preset.description}</span>
                    {preset.fillIn && <span className="flowPresetFill">{preset.fillIn}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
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

  /* Build mode: one step per screen — files, one stage at a time, final. */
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

        <FlowWizard
          stages={active.stages}
          items={items}
          docks={docks}
          doneMarks={doneMarks}
          start={start}
          producesOwnFiles={producesOwnFiles}
          blockingProblem={blockingProblem}
          running={running}
          step={Math.max(0, Math.min(buildStep, active.stages.length + 1))}
          onStep={setBuildStep}
          onInsert={(op, at) => insertStage(op, at)}
          onMoveStage={moveStage}
          onRemove={removeStage}
          onUpdate={updateStage}
          onDock={(i, outputs) => handleDock(i, outputs)}
          onDoneChange={(i, done) => setDoneMarks((prev) => ({ ...prev, [i]: done }))}
          onOpenScanner={(i) => openScannerForStage(i)}
          onRun={() => void startRun()}
          onClearFiles={() => setItems([])}
          onClearDocks={() => { setDocks({}); setDoneMarks({}) }}
        />
      </div>
    </div>
  )
}

/** Exposed for the e2e suite, which drives the builder without a browser store. */
export { nearestLegalSlot }
