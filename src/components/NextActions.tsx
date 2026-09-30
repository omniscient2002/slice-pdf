import { useMemo } from 'react'
import { ArrowRight, Info } from 'lucide-react'
import type { ProcessedOutput, ToolId } from '../types'
import { usePdfStore } from '../store'
import { artifactFor, limitedNote, nextActionsFor, type NextAction } from '../services/nextActions'

/**
 * What to do with the file you have just made.
 *
 * The three most likely follow-ups sit next to the download as buttons, because
 * "compress it" after a merge is the next thing almost everyone wants and should
 * not cost a menu. Everything else that works is one dropdown away, and the
 * things that do not work are not there at all — offering "Unlock" on a file
 * with no password, or a page orderer on a Word document, teaches nothing and
 * costs a click to find out.
 *
 * The restriction is derived from the output itself, so a Protect result offers
 * only Unlock and a Convert result offers only the way back. See
 * `services/nextActions.ts` for why.
 */

interface NextActionsProps {
  /** The results the tool just produced. */
  outputs: ProcessedOutput[]
  /** The tool that produced them, used to rank. */
  sourceTool?: ToolId
  /** True when the output is password-protected. */
  encrypted?: boolean
}

export function NextActions({ outputs, sourceTool, encrypted }: NextActionsProps) {
  const continueWithResults = usePdfStore((s) => s.continueWithResults)

  const actions = useMemo(
    () => nextActionsFor(outputs, sourceTool, encrypted),
    [outputs, sourceTool, encrypted]
  )

  if (outputs.length === 0) return null

  const suggested = actions.filter((a) => a.suggested)
  const more = actions.filter((a) => !a.suggested)
  const note = limitedNote(artifactFor(outputs, encrypted), actions.length)

  if (actions.length === 0) {
    return (
      <div className="nextActions">
        <span className="nextActionsLabel">Then</span>
        <p className="nextActionsNote">
          <Info size={13} aria-hidden="true" />
          {note ?? 'There is nothing else to do with this file here.'}
        </p>
      </div>
    )
  }

  const go = (action: NextAction) => {
    if (!action.tool) return
    void continueWithResults(outputs, action.tool)
  }

  return (
    <div className="nextActions">
      <span className="nextActionsLabel">Then</span>

      <div className="nextActionsChips">
        {suggested.map((action) => (
          <button
            key={action.op}
            type="button"
            className="nextActionBtn"
            title={action.why}
            onClick={() => go(action)}
          >
            {action.label}
            {action.interactive && <span className="nextActionOpens">opens in a tool</span>}
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        ))}
      </div>

      {more.length > 0 && (
        <label className="nextActionsMore">
          <span className="visually-hidden">Every other operation that works on this file</span>
          <select
            className="input"
            value=""
            onChange={(e) => {
              const found = more.find((a) => a.op === e.target.value)
              if (found) {
                go(found)
                e.target.value = ''
              }
            }}
          >
            <option value="">More actions…</option>
            <optgroup label="Everything else that works here">
              {more.map((action) => (
                <option key={action.op} value={action.op}>
                  {action.label}
                  {action.interactive ? ' — needs you' : ''}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      )}

      {note && (
        <p className="nextActionsNote">
          <Info size={13} aria-hidden="true" />
          {note}
        </p>
      )}
    </div>
  )
}
