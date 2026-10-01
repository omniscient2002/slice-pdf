import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DndContext, DragOverlay, closestCenter,
  useDraggable, useDroppable,
  type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { AlertTriangle, GripVertical, Layers, Lock, Plus, Trash2 } from 'lucide-react'
import { getOp, type OpId } from '../../services/operations'
import {
  ARTIFACT_LABEL, currentArtifact, defaultParams, missingParams, nextOptions,
  overrideCount, relocateStage, validateFlow, type ArtifactKind,
} from '../../services/flowGraph'
import type { FlowItem, StageConfig } from '../../services/flowTypes'
import { sortableKeyboardCoordinates, useDndSensors } from '../../hooks/useDndSensors'
import { StageFields } from './StageFields'

/**
 * The flow builder, built by dragging.
 *
 * Two things are draggable: an operation out of the palette onto the canvas, and
 * a stage from one position to another inside it. The second is where the
 * guardrails earn their keep — dropping an operation into a slot it cannot read
 * snaps it to the nearest legal one and says so, rather than producing a flow
 * that fails twenty minutes into a run.
 */

const GROUP_ORDER = ['Fix', 'Shape', 'Size', 'Mark up', 'Info', 'Name', 'Finish'] as const

export interface FlowCanvasProps {
  stages: StageConfig[]
  /** The files the first stage will receive, so per-file counts are honest. */
  items: FlowItem[]
  /** What the first stage receives: a plain PDF, or a locked one. */
  start: ArtifactKind
  onInsert: (op: OpId, at: number) => void
  onMove: (from: number, to: number) => void
  onRemove: (index: number) => void
  onUpdate: (index: number, stage: StageConfig) => void
  onOpenInspector: (index: number) => void
  inspectorIndex: number | null
  /** The per-file panel, rendered beneath the step it was opened from. */
  inspector?: React.ReactNode
}

export function FlowCanvas({
  stages, items, start, onInsert, onMove, onRemove, onUpdate, onOpenInspector, inspectorIndex,
  inspector,
}: FlowCanvasProps) {
  const [draggingOp, setDraggingOp] = useState<OpId | null>(null)
  const [note, setNote] = useState<string | null>(null)


  // Shared with every other drag surface, so this one is not the odd one out
  // that only works if you happen to have a mouse.
  const sensors = useDndSensors()

  const options = useMemo(() => nextOptions(stages, start), [stages, start])

  /**
   * Roving tab index over the palette.
   *
   * The palette is twenty buttons, and every one of them was its own tab stop.
   * To reach the flow steps from the top of the page you had to tab through the
   * entire operation list first, which is the part of this screen nobody wanted
   * to use. A single tab stop that then moves with the arrow keys is the pattern
   * for a grid of controls: one stop to enter the list, arrows to choose within
   * it, Tab to leave.
   *
   * Enabled options only — a disabled button cannot hold focus, so it is skipped
   * in the ring as well as skipped on click.
   */
  const selectableOps = useMemo(() => options.filter((o) => o.allowed).map((o) => o.op), [options])
  const [paletteCursor, setPaletteCursor] = useState(0)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])

  // The legal set changes as steps are added, so keep the cursor on something
  // reachable rather than leaving it pointing at an option that just went away.
  useEffect(() => {
    if (paletteCursor >= selectableOps.length) {
      setPaletteCursor(Math.max(0, selectableOps.length - 1))
    }
  }, [selectableOps.length, paletteCursor])

  /** Moves focus within the palette, wrapping at both ends. */
  const movePaletteCursor = useCallback((delta: number) => {
    setPaletteCursor((current) => {
      const count = selectableOps.length
      if (count === 0) return 0
      return (current + delta + count) % count
    })
  }, [selectableOps.length])
  const artifact = currentArtifact(stages, start)
  const complete = artifact !== 'pdf' && artifact !== 'locked-pdf'
  const problems = validateFlow(stages, start)

  // dnd-kit announces the default drag lifecycle, which for this canvas means
  // "draggable item 3" — no use to someone who cannot see the steps. Naming the
  // step and saying where it landed is the difference between an announcement
  // and information.
  const announcements = useMemo(() => ({
    onDragStart: ({ active }: { active: { id: string | number } }) => {
      const id = String(active.id)
      if (id.startsWith('stage:')) {
        const i = Number(id.slice(6))
        const stage = stages[i]
        return stage ? `Picked up step ${i + 1} of ${stages.length}, ${getOp(stage.op).label}.` : ''
      }
      const op = id.startsWith('op:') ? getOp(id.slice(3) as OpId) : undefined
      return op ? `Picked up ${op.label}. Move to a step in your flow to add it.` : ''
    },
    onDragOver: ({ over }: { over: { id: string | number } | null }) => {
      if (!over) return ''
      const id = String(over.id)
      if (id.startsWith('stage:')) return `Over step ${Number(id.slice(6)) + 1}.`
      return id.startsWith('slot:') ? 'Over the end of the flow.' : ''
    },
    onDragEnd: ({ active, over }: { active: { id: string | number }, over: { id: string | number } | null }) => {
      if (!over) return `${String(active.id).startsWith('stage:') ? 'Step' : 'Item'} dropped.`
      const from = String(active.id)
      const to = String(over.id)
      if (!from.startsWith('stage:')) return 'Step added.'
      const a = Number(from.slice(6))
      const b = to.startsWith('stage:') ? Number(to.slice(6)) : stages.length
      return `Step ${a + 1} moved to position ${b + 1} of ${stages.length}.`
    },
    onDragCancel: () => 'Move cancelled.',
  }), [stages])

  const onDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id)
    if (id.startsWith('op:')) setDraggingOp(id.slice(3) as OpId)
  }

  const onDragOver = (event: DragOverEvent) => {
    // Only the insertion point matters here; a stage drag is handled on drop.
    if (!event.over) return
  }

  const onDragEnd = (event: DragEndEvent) => {
    const activeId = String(event.active.id)
    const overId = event.over ? String(event.over.id) : null
    setDraggingOp(null)
    if (!overId) return

    const overIndex = overId.startsWith('slot:') ? Number(overId.slice(5)) : stages.length
    const slot = clamp(overIndex, 0, stages.length)

    if (activeId.startsWith('op:')) {
      const op = activeId.slice(3) as OpId
      const allowed = options.find((o) => o.op === op)?.allowed
      if (!allowed) {
        setNote(options.find((o) => o.op === op)?.reason ?? 'That step cannot go here.')
        return
      }
      const landed = nearestLegalSlot(stages, op, slot, start)
      if (landed !== slot) {
        setNote(`Placed after step ${landed + 1} — ${getOp(op).label} cannot read what comes before it there.`)
      } else {
        setNote(null)
      }
      onInsert(op, landed)
      return
    }

    const from = Number(activeId.replace('stage:', ''))
    if (Number.isNaN(from)) return
    const to = clamp(overId.startsWith('slot:') ? Number(overId.slice(5)) : stages.length, 0, stages.length - 1)
    const moved = relocateStage(stages, from, to)
    if (moved.stages !== stages) onMove(from, moved.landedAt)
    if (moved.snapped) {
      setNote(`Moved to step ${moved.landedAt + 1} — it cannot go where you dropped it.`)
    } else {
      setNote(null)
    }
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDraggingOp(null)}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            'Press space to pick up a step. Use the arrow keys to move it, then press space again to drop it, or escape to cancel.',
        },
      }}
    >
      <div className="flowBuilder">
        <div className="flowBuilderMain">
          <div className="flowCanvasHead">
            <h3 className="flowCanvasTitle">
              {stages.length === 0 ? 'Drag a step in to start' : 'Your flow'}
            </h3>
            <p className="flowCanvasNow">
              {stages.length === 0 ? (
                <>Steps read from the files you add, and each one receives what the one before it produced.</>
              ) : (
                <>The last step produces a <strong>{ARTIFACT_LABEL[artifact]}</strong>.</>
              )}
            </p>
          </div>

          {complete && stages.length > 0 && (
            <p className="flowNote">
              <Lock size={13} /> Nothing can follow a {ARTIFACT_LABEL[artifact]}, so the flow ends here.
              Remove a step to keep building.
            </p>
          )}

          <SortableContext items={stages.map((_, i) => `stage:${i}`)} strategy={verticalListSortingStrategy}>
            <ol className="flowSteps">
              {stages.map((stage, index) => (
                <Fragment key={`${stage.op}-${index}`}>
                  <StageCard
                    stage={stage}
                    index={index}
                    total={stages.length}
                    items={items}
                    open={inspectorIndex === index}
                    onUpdate={(next) => onUpdate(index, next)}
                    onRemove={() => onRemove(index)}
                    onOpenInspector={() => onOpenInspector(index)}
                  />
                  {/*
                    The inspector opens directly beneath the step it belongs
                    to. Rendering it below the whole builder meant clicking
                    "Set each file" on step 2 put the panel off-screen, with no
                    visible link between the two.
                  */}
                  {inspectorIndex === index && inspector}
                </Fragment>
              ))}
              <Slot index={stages.length} disabled={complete} />
            </ol>
          </SortableContext>

          {note && (
            <p className="flowNote flowNoteWarn">
              <AlertTriangle size={13} /> {note}
            </p>
          )}
          {problems.length > 0 && (
            <p className="flowNote flowNoteWarn">
              <AlertTriangle size={13} /> {problems[0].message}
            </p>
          )}
        </div>

        <aside className="flowPalette" aria-label="Operations">
          <div className="flowPaletteHead">
            <Layers size={15} />
            <h3 className="flowPaletteTitle">Operations</h3>
          </div>
          <p className="flowPaletteHelp">
            Drag one onto the flow, or tap to add it at the end. Keyboard: Tab here, then
            the arrow keys.
          </p>

          {/*
            One labelled list rather than seven fieldsets: the arrow keys move
            between options across group boundaries, which a fieldset per group
            would break, and a screen reader announces the group as part of each
            option's name anyway.
          */}
          <div
            className="flowPickerGroups"
            role="listbox"
            aria-label="Operations you can add to this flow"
            aria-orientation="vertical"
            /*
             * Capture phase, and stopping propagation, on purpose.
             *
             * Each palette option is also a dnd-kit draggable, so its own keydown
             * handler claims Arrow and Space/Enter as drag controls. Left alone it
             * would swallow every key this list needs: arrows would start a drag
             * instead of moving, and Enter on a focused option would do nothing at
             * all. Handling it here first means the palette is a list you can move
             * through and add from with a keyboard, which is what a keyboard user
             * actually wants — the flow *steps* remain sortable by keyboard.
             */
            onKeyDownCapture={(event) => {
              const enterOrSpace = event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar'

              if (enterOrSpace) {
                event.preventDefault()
                event.stopPropagation()
                const op = selectableOps[paletteCursor]
                if (!op) return
                onInsert(op, nearestLegalSlot(stages, op, stages.length, start))
                // Focus follows the option that was just added, so a keyboard
                // user can keep building the flow without re-entering the list.
                setPaletteCursor(selectableOps.indexOf(op))
                return
              }

              let next: number | null = null
              if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = paletteCursor + 1
              else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = paletteCursor - 1
              else if (event.key === 'Home') next = 0
              else if (event.key === 'End') next = selectableOps.length - 1

              if (next === null) return
              event.preventDefault()
              event.stopPropagation()

              const count = selectableOps.length
              if (count === 0) return
              const wrapped = ((next % count) + count) % count
              setPaletteCursor(wrapped)
              // The cursor alone moves nothing visible: the focused element now
              // has tabindex -1 and nothing has put focus on its replacement.
              optionRefs.current[wrapped]?.focus()
            }}
          >
            {GROUP_ORDER.map((group) => {
              const inGroup = options.filter((o) => getOp(o.op).group === group)
              if (inGroup.length === 0) return null
              return (
                // role=group keeps the headings without breaking the
                // listbox/option relationship: the arrow keys cross group
                // boundaries, which is what makes twenty options one list rather
                // than seven separate ones.
                <div key={group} role="group" aria-label={group} className="flowPickerGroup">
                  <p className="flowPickerLegend" aria-hidden="true">{group}</p>
                  <div className="flowPickerItems">
                    {inGroup.map(({ op, allowed, reason }) => (
                      <PaletteItem
                        key={op}
                        op={op}
                        allowed={allowed}
                        reason={reason}
                        tabbable={allowed && selectableOps[paletteCursor] === op}
                        registerRef={(el) => {
                          const at = selectableOps.indexOf(op)
                          if (at >= 0) optionRefs.current[at] = el
                        }}
                        onAdd={() => {
                          const landed = nearestLegalSlot(stages, op, stages.length, start)
                          onInsert(op, landed)
                        }}
                      />
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </aside>
      </div>

      <DragOverlay>
        {draggingOp && (
          <div className="flowOp flowOpOverlay">
            <span className="flowOpLabel">{getOp(draggingOp).label}</span>
            <span className="flowOpSummary">{getOp(draggingOp).summary}</span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}

function clamp(n: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, n))
}

/**
 * The nearest position where `op` can legally sit.
 *
 * A drag is an intent, not a syntax error. Scanning backwards from where it was
 * dropped and landing it at the first position that type-checks is better than
 * refusing the drop and leaving the user to work out why.
 */
export function nearestLegalSlot(
  stages: StageConfig[],
  op: OpId,
  wanted: number,
  start: ArtifactKind
): number {
  const target = clamp(wanted, 0, stages.length)
  for (let at = target; at >= 0; at -= 1) {
    if (legalAt(stages, op, at, start)) return at
  }
  return stages.length
}

function legalAt(stages: StageConfig[], op: OpId, at: number, start: ArtifactKind): boolean {
  const trial: StageConfig[] = [
    ...stages.slice(0, at),
    { op, defaults: defaultParams(op), overrides: {} },
    ...stages.slice(at),
  ]
  return validateFlow(trial, start).length === 0
}

/* ── A droppable gap between stages ──────────────────────────────────── */

function Slot({ index, disabled }: { index: number; disabled: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot:${index}`, disabled })
  return (
    <li
      ref={setNodeRef}
      className="flowSlot"
      data-over={isOver ? 'true' : 'false'}
      data-disabled={disabled ? 'true' : 'false'}
      aria-hidden="true"
    >
      <span className="flowSlotLine" />
      <Plus size={14} className="flowSlotIcon" />
    </li>
  )
}

/* ── A draggable operation in the palette ───────────────────────────── */

function PaletteItem({
  op, allowed, reason, tabbable, registerRef, onAdd,
}: {
  op: OpId
  allowed: boolean
  reason?: string
  /** True for the one option in the palette that Tab can land on. */
  tabbable: boolean
  registerRef: (el: HTMLButtonElement | null) => void
  onAdd: () => void
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `op:${op}`,
    disabled: !allowed,
  })

  // dnd-kit's own ref plus ours: the palette has to be focusable by arrow key,
  // not only by dnd-kit's sensor.
  const attachRef = (el: HTMLButtonElement | null) => {
    setNodeRef(el)
    registerRef(el)
  }
  const descriptor = getOp(op)

  return (
    <button
      ref={attachRef}
      type="button"
      className="flowOp"
      data-allowed={allowed ? 'true' : 'false'}
      data-dragging={isDragging ? 'true' : 'false'}
      title={reason ?? descriptor.label}
      onClick={() => allowed && onAdd()}
      {...listeners}
      {...attributes}
      /*
       * After the spread on purpose: dnd-kit's `attributes` carry its own role
       * and tabIndex, and spreading it last would silently undo the listbox
       * semantics and put every option back in the tab order.
       */
      role="option"
      aria-selected={false}
      aria-disabled={allowed ? undefined : 'true'}
      // One stop for the whole palette; arrows move within it.
      tabIndex={allowed && tabbable ? 0 : -1}
    >
      <span className="flowOpLabel">
        {descriptor.label}
        {allowed && <GripVertical size={13} className="flowOpGrip" />}
      </span>
      <span className="flowOpSummary">{descriptor.summary}</span>
      {!allowed && reason && <span className="flowOpReason">{reason}</span>}
    </button>
  )
}

/* ── A stage in the canvas ───────────────────────────────────────────── */

function StageCard({
  stage, index, total, items, open, onUpdate, onRemove, onOpenInspector,
}: {
  stage: StageConfig
  index: number
  total: number
  items: FlowItem[]
  open: boolean
  onUpdate: (stage: StageConfig) => void
  onRemove: () => void
  onOpenInspector: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `stage:${index}`,
  })

  const descriptor = getOp(stage.op)
  const missing = missingParams(stage, items.length > 0 ? items : undefined)
  const custom = overrideCount(stage)
  const needsWholeSet = ['merge', 'sort', 'rename', 'export'].includes(stage.op)

  return (
    <li
      ref={setNodeRef}
      className="flowStep"
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-dragging={isDragging ? 'true' : 'false'}
      data-ready={missing.length === 0 ? 'true' : 'false'}
      data-open={open ? 'true' : 'false'}
    >
      <button
        type="button"
        className="flowStepHandle"
        // dnd-kit supplies tabIndex, role and aria-roledescription via
        // `attributes`; this names the step, so the announcement is "Reorder
        // Compress, step 2 of 3" rather than a bare "button".
        aria-label={`Reorder ${descriptor.label}, step ${index + 1} of ${total}`}
        {...listeners}
        {...attributes}
      >
        <GripVertical size={15} />
      </button>
      <span className="flowStepNum">{index + 1}</span>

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

        <StageFields stage={stage} onChange={onUpdate} />

        {needsWholeSet && custom > 0 && (
          <p className="flowStepWarn">
            <AlertTriangle size={12} /> This step works on the whole batch, so its per-file settings
            are ignored.
          </p>
        )}

        <button
          type="button"
          className="flowStepPerFile"
          onClick={onOpenInspector}
          aria-expanded={open}
        >
          {custom > 0 ? `${custom} file${custom === 1 ? '' : 's'} set individually` : 'Set each file'}
          {custom > 0 && <span className="flowStepPerFileDot" />}
        </button>
      </div>

      <button
        type="button"
        className="flowIconBtn"
        onClick={onRemove}
        disabled={total === 1 && index === 0}
        aria-label={`Remove ${descriptor.label}`}
        title={`Remove ${descriptor.label}`}
      >
        <Trash2 size={15} />
      </button>
    </li>
  )
}
