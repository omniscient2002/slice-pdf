import { useActiveTool } from '../../hooks/useRoute'
import { Check, AlertTriangle } from 'lucide-react'
import { ReactNode, useEffect } from 'react'
import { mascot } from '../../mascot'
import { usePdfStore } from '../../store'
import { NextActions } from '../NextActions'
import type { ToolId } from '../../types'

interface SuccessScreenProps {
  title: string
  description: string
  /** The download and "start over" buttons. */
  actions: ReactNode
  children?: ReactNode
  /** Tool that produced this result; drives the "then…" ranking. */
  sourceTool?: ToolId
  /**
   * The results this tool produced.
   *
   * Passed explicitly rather than read from the store because seven of the
   * thirteen tool views never wrote their output there. That made this screen
   * read whatever the *previous* tool had left behind — compress a file, then
   * merge, and the follow-up row offered to act on the compress output. The
   * store is still the fallback so no caller has to pass it to get the title
   * and warnings right.
   */
  outputs?: import('../../types').ProcessedOutput[]
  /** True when the produced file is password-protected. */
  encrypted?: boolean
}

export function SuccessScreen({
  title, description, actions, children, sourceTool, outputs, encrypted,
}: SuccessScreenProps) {
  // One central success signal for every tool that reports completion.
  useEffect(() => {
    mascot.emit({ event: 'ACTION_SUCCESS', context: { title } })
  }, [title])

  const storeResults = usePdfStore((s) => s.results)
  const activeTool = useActiveTool()

  const results = outputs ?? storeResults
  const warnings = Array.from(new Set(results.flatMap((r) => r.warnings ?? [])))

  // The tool currently on screen is the one that produced the result, so this
  // needs no wiring in each of the tool views.
  const origin = sourceTool ?? activeTool

  return (
    <div className="toolEmptyState">
      <div className="toolHero">
        <div className="success-icon-container">
          <Check size={32} className="success-tick" />
        </div>
        <h2>{title}</h2>
        <p>{description}</p>

        {warnings.length > 0 && (
          <div className="resultWarnings" role="status">
            <AlertTriangle size={18} aria-hidden="true" />
            <div>
              <strong>Heads up</strong>
              <ul>
                {warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            </div>
          </div>
        )}

        {children}

        {/*
          The download and the follow-ups live in one cluster, because "compress
          it" is the next click for most people who have just merged four files
          and it should not be a menu away.
        */}
        <div className="successActions">
          <div className="successActionRow">{actions}</div>
          <NextActions outputs={results} sourceTool={origin} encrypted={encrypted} />
        </div>
      </div>
    </div>
  )
}
