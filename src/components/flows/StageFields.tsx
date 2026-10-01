import type { ParamSpec } from '../../services/flowGraph'
import { paramsFor, setDefault } from '../../services/flowGraph'
import type { StageConfig } from '../../services/flowTypes'
import { NAME_TOKENS } from '../../services/naming'

/**
 * A stage's batch-level settings, inline on the card.
 *
 * Everything here says "applies to all of them". That distinction has to be
 * visible, or the per-file overrides look like a second, competing set of
 * settings rather than a deliberate exception to this one — and the user
 * changes a value here, runs the flow, and cannot work out why one file
 * behaved differently.
 */

export interface StageFieldsProps {
  stage: StageConfig
  onChange: (stage: StageConfig) => void
}

export function StageFields({ stage, onChange }: StageFieldsProps) {
  const specs = paramsFor(stage.op)
  if (specs.length === 0) return null

  const visible = specs.filter((spec) => isVisible(spec, stage))
  if (visible.length === 0) return null

  const set = (key: string, value: unknown) => onChange(setDefault(stage, key, value))

  return (
    <div className="flowParams">
      {visible.map((spec) => (
        <Field key={`${spec.key}-${spec.type}`} spec={spec} stage={stage} onChange={set} />
      ))}
    </div>
  )
}

function isVisible(spec: ParamSpec, stage: StageConfig): boolean {
  if (!spec.showWhen) return true
  return String(stage.defaults[spec.showWhen.key] ?? '') === spec.showWhen.equals
}

function Field({
  spec, stage, onChange,
}: {
  spec: ParamSpec
  stage: StageConfig
  onChange: (key: string, value: unknown) => void
}) {
  const value = stage.defaults[spec.key]

  if (spec.type === 'toggle') {
    return (
      <label className="flowParamToggle">
        <input
          type="checkbox"
          checked={value === true}
          onChange={(e) => onChange(spec.key, e.target.checked)}
        />
        <span>{spec.label}</span>
      </label>
    )
  }

  return (
    <label className="flowParam">
      <span className="flowParamLabel">
        {spec.label}
        {spec.perFile === false && <span className="flowParamTag">batch only</span>}
      </span>
      {spec.type === 'select' ? (
        <select
          className="input"
          value={String(value ?? '')}
          onChange={(e) => onChange(spec.key, e.target.value)}
        >
          {spec.options?.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      ) : (
        <input
          className="input"
          type={inputType(spec)}
          value={String(value ?? '')}
          min={spec.min}
          max={spec.max}
          minLength={spec.minLength}
          step={spec.step}
          placeholder={spec.placeholder}
          autoComplete="off"
          onChange={(e) => onChange(spec.key, e.target.value)}
        />
      )}
      {spec.key === 'template' && <TokenRow value={String(value ?? '')} onChange={(v) => onChange(spec.key, v)} />}
      {spec.help && <span className="flowParamHelp">{spec.help}</span>}
    </label>
  )
}

function inputType(spec: ParamSpec): string {
  if (spec.type === 'password') return 'password'
  if (spec.type === 'number') return 'number'
  return 'text'
}

/**
 * Insertable name tokens.
 *
 * Typing `{origin}_{index:3}` correctly is the difference between a naming rule
 * that works and one that silently produces forty files called `{origin}.pdf`,
 * so the tokens are one tap away rather than something to remember.
 */
function TokenRow({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <span className="flowTokens">
      {NAME_TOKENS.map((token) => (
        <button
          key={token.token}
          type="button"
          className="flowToken"
          title={token.label}
          onClick={() => {
            if (value.includes(token.token)) return
            const glue = value && !value.endsWith('_') && !value.endsWith('-') ? '' : ''
            onChange(value + glue + token.token)
          }}
        >
          {token.token}
        </button>
      ))}
    </span>
  )
}
