import { useMemo, useState } from 'react'
import { Check, RotateCcw, Sliders, X } from 'lucide-react'
import type { FlowItem, StageConfig } from '../../services/flowTypes'
import {
  clearOverride, missingParams, overrideCount, paramsFor, perFileParams, resolveParams,
  setDefault, setOverride, supportsPerFile, type ParamSpec,
} from '../../services/flowGraph'
import { getOp } from '../../services/operations'
import { formatBytes } from '../../services/fileHelpers'
import { PagePicker } from './editors/PagePicker'
import { LevelMeter } from './editors/LevelMeter'

/**
 * The per-file settings table.
 *
 * This is the component the old builder did not have, and its absence is why
 * "open each PDF and split it" or "give this one a different compression level"
 * was impossible: a stage had exactly one parameter set, shared by every file.
 *
 * The shape follows from that. A stage's inline row sets the *batch* setting,
 * once. Anything the user wants to vary lives here, in a row per file, with a
 * visible count of how many files have been given their own answer. Both layers
 * are the same parameter — an override wins, the default catches the rest — so
 * there is no second source of truth to keep in step.
 */

export interface StageInspectorProps {
  stage: StageConfig
  /** The files this stage will receive. */
  items: FlowItem[]
  onChange: (stage: StageConfig) => void
  onClose: () => void
}

export function StageInspector({ stage, items, onChange, onClose }: StageInspectorProps) {
  const descriptor = getOp(stage.op)
  const specs = perFileParams(stage.op)
  const canVary = supportsPerFile(stage.op)
  const custom = overrideCount(stage)
  const editor = useInspectorEditor(stage)

  const missing = useMemo(() => missingParams(stage, items), [stage, items])

  return (
    <div className="flowInspector" role="dialog" aria-label={`${descriptor.label} settings for each file`}>
      <div className="flowInspectorHead">
        <div>
          <h3 className="flowInspectorTitle">
            {descriptor.label} — per file
            {custom > 0 && <span className="flowInspectorBadge">{custom} of {items.length} changed</span>}
          </h3>
          <p className="flowInspectorSub">
            {canVary
              ? 'Anything you change here applies to that file only. Everything else keeps the batch setting.'
              : `${descriptor.label} works on the whole batch at once, so there is nothing to set per file.`}
          </p>
        </div>
        <button type="button" className="flowIconBtn" onClick={onClose} aria-label="Close per-file settings">
          <X size={16} />
        </button>
      </div>

      {missing.length > 0 && (
        <p className="flowInspectorWarn">
          <Sliders size={13} />
          Still needed for {missing.map((m) => m.label.toLowerCase()).join(', ')}. Set it for the batch
          above, or for each file here.
        </p>
      )}

      {editor === 'pagePicker' && <PagePickerColumn stage={stage} items={items} onChange={onChange} />}

      {editor === 'levelMeter' && (
        <LevelMeterColumn stage={stage} items={items} onChange={onChange} />
      )}

      {editor === 'nameField' && <NameColumn stage={stage} items={items} onChange={onChange} />}

      {!editor && canVary && specs.length > 0 && (
        <SpecColumn stage={stage} items={items} specs={specs} onChange={onChange} />
      )}

      {canVary && specs.length === 0 && !editor && (
        <p className="flowPickerNote">This step has no settings to vary per file.</p>
      )}
    </div>
  )
}

/** Which rich editor, if any, this stage shows instead of a plain column set. */
function useInspectorEditor(stage: StageConfig): 'pagePicker' | 'levelMeter' | 'nameField' | null {
  if (stage.op === 'split') return 'pagePicker'
  if (stage.op === 'compress') return 'levelMeter'
  if (stage.op === 'rename') return 'nameField'
  return null
}

/* ── The generic per-file column list ─────────────────────────────────── */

function SpecColumn({
  stage, items, specs, onChange,
}: {
  stage: StageConfig
  items: FlowItem[]
  specs: ParamSpec[]
  onChange: (stage: StageConfig) => void
}) {
  const visible = specs.filter((s) => !s.showWhen)
  return (
    <div className="flowSpecTable">
      <div className="flowSpecHead">
        <span className="flowSpecFile">File</span>
        {visible.map((spec) => (
          <span key={spec.key} className="flowSpecCol" title={spec.help ?? spec.label}>{spec.label}</span>
        ))}
        <span className="flowSpecCol" />
      </div>
      {items.map((item) => (
        <SpecRow key={item.id} stage={stage} item={item} specs={visible} onChange={onChange} />
      ))}
    </div>
  )
}

function SpecRow({
  stage, item, specs, onChange,
}: {
  stage: StageConfig
  item: FlowItem
  specs: ParamSpec[]
  onChange: (stage: StageConfig) => void
}) {
  const params = resolveParams(stage, item.id)
  const own = !!stage.overrides[item.id]
  const set = (key: string, value: unknown) => onChange(setOverride(stage, item.id, key, value))
  const reset = () => onChange(clearOverride(stage, item.id))

  return (
    <div className="flowSpecRow" data-custom={own ? 'true' : 'false'}>
      <span className="flowSpecFile" title={item.name}>
        {item.name}
        <span className="flowSpecMeta">{item.pages}p · {formatBytes(item.bytes.byteLength)}</span>
      </span>
      {specs.map((spec) => (
        <span key={spec.key} className="flowSpecCol">
          <SpecField spec={spec} value={params[spec.key]} onChange={(v) => set(spec.key, v)} />
        </span>
      ))}
      <span className="flowSpecCol flowSpecColAction">
        <button
          type="button"
          className="flowIconBtn"
          onClick={reset}
          disabled={!own}
          title={own ? `Back to the batch setting` : 'Already using the batch setting'}
          aria-label={`Reset ${item.name} to the batch setting`}
        >
          <RotateCcw size={14} />
        </button>
      </span>
    </div>
  )
}

function SpecField({
  spec, value, onChange,
}: {
  spec: ParamSpec
  value: unknown
  onChange: (value: unknown) => void
}) {
  if (spec.type === 'toggle') {
    return (
      <label className="flowToggle">
        <input
          type="checkbox"
          checked={value === true}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span>{value === true ? 'Yes' : 'No'}</span>
      </label>
    )
  }
  if (spec.type === 'select') {
    return (
      <select
        className="input"
        value={String(value ?? '')}
        aria-label={spec.label}
        onChange={(e) => onChange(e.target.value)}
      >
        {spec.options?.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    )
  }
  return (
    <input
      className="input"
      type={spec.type === 'number' ? 'number' : 'text'}
      value={String(value ?? '')}
      min={spec.min}
      max={spec.max}
      placeholder={spec.placeholder}
      onChange={(e) => onChange(spec.type === 'number' ? e.target.value : e.target.value)}
    />
  )
}

/* ── Split: page grids, one per file ─────────────────────────────────── */

function PagePickerColumn({
  stage, items, onChange,
}: {
  stage: StageConfig
  items: FlowItem[]
  onChange: (stage: StageConfig) => void
}) {
  // Open on the first file rather than making the user ask twice: switching to
  // the page grid is a decision to look at pages, so show them.
  const [open, setOpen] = useState<string | null>(() => items[0]?.id ?? null)
  const mode = String(resolveParams(stage, null).mode ?? 'every-page')

  if (mode !== 'ranges') {
    return (
      <div className="flowPickerNote">
        <Sliders size={14} />
        <span>
          This step is set to <strong>{mode === 'every-n' ? 'groups of N pages' : 'one file per page'}</strong>,
          which is the same for every file. To choose the cut for each one, switch the step to{' '}
          <strong>only these pages</strong> and the page grid will open here.
        </span>
        <button
          type="button"
          className="flowLinkBtn"
          onClick={() => onChange(setDefault(stage, 'mode', 'ranges'))}
        >
          Choose pages for each file
        </button>
      </div>
    )
  }

  return (
    <div className="flowPickerList">
      {items.map((item) => {
        // The ranges already typed for this file, or undefined when it is
        // still following the batch default.
        const own = resolveParams(stage, item.id).ranges
        const ownText = typeof own === 'string' && own.trim() ? own.trim() : ''
        const expanded = open === item.id
        return (
          <div key={item.id} className="flowPickerItem" data-open={expanded ? 'true' : 'false'}>
            <button
              type="button"
              className="flowPickerItemHead"
              onClick={() => setOpen(expanded ? null : item.id)}
              aria-expanded={expanded}
            >
              <span className="flowPickerItemName">{item.name}</span>
              <span className="flowPickerItemMeta">
                {item.pages} page{item.pages === 1 ? '' : 's'}
                {ownText
                  ? <span className="flowChip">{ownText}</span>
                  : <span className="flowChip flowChipMuted">batch default</span>}
              </span>
              <Chevron open={expanded} />
            </button>
            {expanded && (
              <div className="flowPickerItemBody">
                <PagePicker
                  item={item}
                  value={ownText}
                  onChange={(ranges) => onChange(setOverride(stage, item.id, 'ranges', ranges))}
                />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function Chevron({ open }: { open: boolean }) {
  return (
    <span className="flowChevron" data-open={open ? 'true' : 'false'} aria-hidden="true">
      ▾
    </span>
  )
}

/* ── Compress: a level and a live size for each file ─────────────────── */

function LevelMeterColumn({
  stage, items, onChange,
}: {
  stage: StageConfig
  items: FlowItem[]
  onChange: (stage: StageConfig) => void
}) {
  const levelSpec = paramsFor('compress').find((s) => s.key === 'level')!

  return (
    <div className="flowSpecTable">
      <div className="flowSpecHead">
        <span className="flowSpecFile">File</span>
        <span className="flowSpecCol">Level</span>
        <span className="flowSpecCol">Try under (KB)</span>
        <span className="flowSpecCol" />
      </div>
      {items.map((item) => {
        const params = resolveParams(stage, item.id)
        const own = !!stage.overrides[item.id]
        return (
          <div key={item.id} className="flowSpecRow" data-custom={own ? 'true' : 'false'}>
            <span className="flowSpecFile" title={item.name}>
              {item.name}
              <span className="flowSpecMeta">{formatBytes(item.bytes.byteLength)}</span>
            </span>
            <span className="flowSpecCol">
              <LevelMeter
                spec={levelSpec}
                value={params.level}
                onChange={(v) => onChange(setOverride(stage, item.id, 'level', v))}
              />
            </span>
            <span className="flowSpecCol">
              <input
                className="input"
                type="number"
                min={0}
                value={String(params.targetKb ?? 0)}
                onChange={(e) => onChange(setOverride(stage, item.id, 'targetKb', e.target.value))}
              />
            </span>
            <span className="flowSpecCol flowSpecColAction">
              <button
                type="button"
                className="flowIconBtn"
                onClick={() => onChange(clearOverride(stage, item.id))}
                disabled={!own}
                title={own ? 'Back to the batch setting' : 'Already using the batch setting'}
                aria-label={`Reset ${item.name}`}
              >
                <RotateCcw size={14} />
              </button>
            </span>
          </div>
        )
      })}
      <p className="flowPagePickerHelp">
        A target tries the level first, then steps up through the stronger ones until the file fits.
        Leave it at 0 to use the level on its own.
      </p>
    </div>
  )
}

/* ── Rename: a name field per file ───────────────────────────────────── */

function NameColumn({
  stage, items, onChange,
}: {
  stage: StageConfig
  items: FlowItem[]
  onChange: (stage: StageConfig) => void
}) {
  const mode = String(resolveParams(stage, null).mode ?? 'template')
  if (mode === 'keep') {
    return <div className="flowPickerNote">Names are being left exactly as they are.</div>
  }

  return (
    <div className="flowSpecTable">
      <div className="flowSpecHead">
        <span className="flowSpecFile">File</span>
        <span className="flowSpecCol">Name</span>
        <span className="flowSpecCol" />
      </div>
      {items.map((item) => {
        const value = stage.overrides[item.id]?.template
        const own = typeof value === 'string' && value.trim().length > 0
        return (
          <div key={item.id} className="flowSpecRow" data-custom={own ? 'true' : 'false'}>
            <span className="flowSpecFile" title={item.name}>
              {item.name}
              <span className="flowSpecMeta">now: {item.name}</span>
            </span>
            <span className="flowSpecCol">
              <input
                className="input"
                value={own ? String(value) : ''}
                placeholder="follow the batch rule"
                onChange={(e) => onChange(setOverride(stage, item.id, 'template', e.target.value))}
              />
            </span>
            <span className="flowSpecCol flowSpecColAction">
              <button
                type="button"
                className="flowIconBtn"
                onClick={() => onChange(clearOverride(stage, item.id))}
                disabled={!own}
                title={own ? 'Follow the batch rule again' : 'Already following the batch rule'}
                aria-label={`Reset the name for ${item.name}`}
              >
                {own ? <RotateCcw size={14} /> : <Check size={14} />}
              </button>
            </span>
          </div>
        )
      })}
      <p className="flowPagePickerHelp">
        Leave a box blank to follow the batch rule. Type a name to give that file its own — the
        extension is added for you. Any duplicate is numbered so nothing is overwritten.
      </p>
    </div>
  )
}
