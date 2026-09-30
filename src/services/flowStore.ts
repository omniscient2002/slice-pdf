import { isOp } from './operations'
import { defaultParams, validateFlow } from './flowGraph'
import type { StageConfig } from './flowTypes'

/**
 * Flow *templates*, saved in this browser only.
 *
 * The privacy promise the whole app rests on — nothing is uploaded, there is no
 * account — applies here too. What is deliberately **not** saved is a stage's
 * per-file `overrides`: they are keyed by `FlowItem.id`, and those ids are
 * minted per run and mean nothing tomorrow. Persisting them would resurrect a
 * set of answers about files the user has long since closed, and every one of
 * them would be wrong. Templates carry the rules; the decisions come fresh.
 */

export interface UserFlow {
  id: string
  name: string
  stages: StageConfig[]
  createdAt: number
  updatedAt: number
}

const KEY = 'slicepdf.flows.v3'
const MAX_FLOWS = 100

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}

export function newFlowId(): string {
  return `flow-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function makeFlow(stages: StageConfig[] = [], name = 'My flow'): UserFlow {
  const now = Date.now()
  return { id: newFlowId(), name, stages, createdAt: now, updatedAt: now }
}

function coerceStage(value: unknown): StageConfig | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<StageConfig>
  if (typeof raw.op !== 'string' || !isOp(raw.op)) return null

  const defaults = raw.defaults && typeof raw.defaults === 'object' ? { ...raw.defaults } : {}
  // Re-apply defaults so a template saved before a field existed still opens,
  // and drop any key the operation no longer declares.
  const known = new Set(Object.keys(defaultParams(raw.op)))
  const clean: Record<string, unknown> = { ...defaultParams(raw.op) }
  for (const [key, val] of Object.entries(defaults)) {
    if (known.has(key)) clean[key] = val
  }

  return { op: raw.op, defaults: clean, overrides: {} }
}

function isValidFlow(value: unknown): value is UserFlow {
  if (!value || typeof value !== 'object') return false
  const f = value as Partial<UserFlow>
  if (typeof f.id !== 'string' || typeof f.name !== 'string') return false
  if (!Array.isArray(f.stages) || f.stages.length === 0) return false
  return f.stages.every((s) => coerceStage(s) !== null)
}

/**
 * Read saved templates, discarding anything malformed.
 *
 * A corrupt entry must never take the whole list down with it, so each record is
 * validated on the way in rather than trusting the stored JSON — and a template
 * whose chain no longer type-checks against today's operations is dropped too,
 * because offering a flow that cannot run is worse than not offering it.
 */
export function loadFlows(): UserFlow[] {
  const store = storage()
  if (!store) return []
  try {
    const raw = store.getItem(KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    return parsed
      .filter(isValidFlow)
      .map((f) => ({
        ...f,
        stages: f.stages.map((s) => coerceStage(s)!).filter(Boolean),
        createdAt: typeof f.createdAt === 'number' ? f.createdAt : Date.now(),
        updatedAt: typeof f.updatedAt === 'number' ? f.updatedAt : Date.now(),
      }))
      .filter((f) => f.stages.length > 0 && validateFlow(f.stages).length === 0)
  } catch {
    return []
  }
}

export function saveFlows(flows: UserFlow[]): void {
  const store = storage()
  if (!store) return
  try {
    // Overrides are stripped on the way out as well as on the way in: storage
    // is the one place a stale item id could outlive the run that made it.
    const payload = flows.slice(0, MAX_FLOWS).map((f) => ({
      ...f,
      stages: f.stages.map((s) => ({ op: s.op, defaults: s.defaults, overrides: {} })),
    }))
    store.setItem(KEY, JSON.stringify(payload))
  } catch {
    // A full or blocked quota must not break the builder; the flow stays in
    // memory for this session.
  }
}

export function upsertFlow(flows: UserFlow[], flow: UserFlow): UserFlow[] {
  const stamped = { ...flow, updatedAt: Date.now() }
  const index = flows.findIndex((f) => f.id === stamped.id)
  const next = index === -1
    ? [stamped, ...flows]
    : flows.map((f, i) => (i === index ? stamped : f))
  saveFlows(next)
  return next
}

export function removeFlow(flows: UserFlow[], id: string): UserFlow[] {
  const next = flows.filter((f) => f.id !== id)
  saveFlows(next)
  return next
}

/** Whether a saved template still describes a runnable chain. */
export function isRunnable(flow: UserFlow): boolean {
  return flow.stages.length > 0 && validateFlow(flow.stages).length === 0
}

/**
 * A blank flow that only holds the rules, with no per-file answers in it.
 * Used when duplicating a template, so the copy does not inherit decisions
 * about files that are no longer there.
 */
export function asTemplate(flow: UserFlow, name = `${flow.name} copy`): UserFlow {
  return makeFlow(
    flow.stages.map((s) => ({ op: s.op, defaults: { ...s.defaults }, overrides: {} })),
    name
  )
}
