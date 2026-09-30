import type { ParamSpec } from '../../../services/flowGraph'

/**
 * The compression level, as four labelled buttons rather than a dropdown.
 *
 * A select labelled "Recommended" tells the user nothing about what is about to
 * happen to their scanned document. Showing the cost of each choice — how much
 * quality it trades away — is the difference between picking a level and
 * gambling on one. The user is being asked to make a real decision here, so the
 * decision is described.
 */

export interface LevelMeterProps {
  spec: ParamSpec
  value: unknown
  onChange: (value: string) => void
}

const NOTES: Record<string, string> = {
  lossless: 'Nothing is degraded. Rebuilds the file structure only.',
  recommended: 'Usually invisible. The right choice for a mixed batch.',
  strong: 'Images soften. Noticeable on photographs, not on text.',
  extreme: 'Smallest result, and the first place text starts to look rough.',
}

/**
 * Compact button labels.
 *
 * "Recommended" does not fit four-across next to a filename, and truncating it to
 * "Recomme…" is worse than an abbreviation. These are the same short labels the
 * Compress tool uses, so the same word means the same thing in both places; the
 * full level name is the tooltip and the note underneath spells out the cost.
 */
const SHORT: Record<string, string> = {
  lossless: 'Lossless',
  recommended: 'Rec.',
  strong: 'Strong',
  extreme: 'Extreme',
}

export function LevelMeter({ spec, value, onChange }: LevelMeterProps) {
  const current = typeof value === 'string' ? value : String(spec.default ?? 'recommended')
  const note = NOTES[current] ?? ''

  return (
    <div className="flowLevelMeter">
      <div className="flowLevelButtons" role="radiogroup" aria-label={spec.label}>
        {spec.options?.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === current}
            aria-label={option.label}
            className="flowLevelBtn"
            data-active={option.value === current ? 'true' : 'false'}
            onClick={() => onChange(option.value)}
            title={NOTES[option.value] ?? option.label}
          >
            {SHORT[option.value] ?? shortLabel(option.label)}
          </button>
        ))}
      </div>
      {note && <span className="flowLevelNote">{note}</span>}
    </div>
  )
}

/** "Recommended — usually invisible" → "Recommended". */
function shortLabel(label: string): string {
  return label.split('—')[0].trim()
}
