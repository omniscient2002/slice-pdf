import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FileWarning, LoaderCircle } from 'lucide-react'
import { getPdfJs } from '../../../services/pdfJs'
import type { FlowItem } from '../../../services/flowTypes'
import { baseName } from '../../../services/naming'

/**
 * Choose split points by looking at the pages.
 *
 * The request this exists for is "open each PDF and split it". Typing
 * "3, 7-9" cannot show anyone which page is page 7, and the page that a range
 * should start on is the one thing that decides whether the split is right. So
 * this renders the real pages and lets the cut be placed on them.
 *
 * It writes back into the same `ranges` parameter the inline text field uses, so
 * a split configured by hand and a split configured here are the same thing —
 * there is no second, hidden representation for the executor to have to read.
 */

export interface PagePickerProps {
  item: FlowItem
  /** The `ranges` parameter, as text: "1-3, 4-8". */
  value: string
  onChange: (ranges: string) => void
}

/** Parse "1-3, 4, 7-9" back into groups, for the initial selection. */
function parseGroups(text: string, pageCount: number): number[][] {
  const groups: number[][] = []
  for (const chunk of text.split(',')) {
    const token = chunk.trim()
    if (!token) continue
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(token)
    if (range) {
      const from = parseInt(range[1], 10)
      const to = parseInt(range[2], 10)
      const [lo, hi] = from <= to ? [from, to] : [to, from]
      const pages: number[] = []
      for (let p = lo; p <= hi && p <= pageCount; p += 1) pages.push(p)
      if (pages.length) groups.push(pages)
      continue
    }
    const single = parseInt(token, 10)
    if (Number.isFinite(single) && single >= 1 && single <= pageCount) groups.push([single])
  }
  return groups
}

/** Collapse groups into runs of consecutive pages, e.g. [1,2,3,5] → [[1,2,3],[5]]. */
function toRuns(pages: Set<number>): number[][] {
  const sorted = [...pages].sort((a, b) => a - b)
  const runs: number[][] = []
  for (const page of sorted) {
    const last = runs[runs.length - 1]
    if (last && last[last.length - 1] === page - 1) last.push(page)
    else runs.push([page])
  }
  return runs
}

const runText = (run: number[]): string =>
  run.length === 1 ? String(run[0]) : `${run[0]}-${run[run.length - 1]}`

export function PagePicker({ item, value, onChange }: PagePickerProps) {
  const [selected, setSelected] = useState<Set<number>>(
    () => new Set(parseGroups(value, item.pages).flat())
  )
  const [rendering, setRendering] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [loadedFrom, setLoadedFrom] = useState<string | null>(null)

  // Held as bytes, not a File: pdf.js takes the buffer directly and detaches
  // whatever it is given, so a File would have to be read back on every render.
  const data = useMemo(
    () => (item.bytes.byteLength > 0 ? new Uint8Array(item.bytes) : null),
    [item.bytes]
  )

  const document = useRef<any>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!data) return
      setRendering(true)
      setError(null)
      try {
        // Another copy, because pdf.js detaches the buffer it is handed and
        // this item's bytes are still needed for the split itself.
        const pdfjs = await getPdfJs()
        document.current = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise
        if (!cancelled) setRendering(false)
      } catch {
        if (!cancelled) {
          setError('Could not render these pages.')
          setRendering(false)
        }
      }
    }
    void load()
    return () => { cancelled = true }
  }, [data])

  // A different document in the same slot must not keep the previous
  // selection — the page numbers would mean something else entirely.
  const identity = `${item.id}:${item.pages}`
  useEffect(() => {
    if (loadedFrom === identity) return
    setSelected(new Set(parseGroups(value, item.pages).flat()))
    setLoadedFrom(identity)
    // `value` is deliberately not a dependency: this re-seeds on a new document,
    // not on every keystroke of the text field above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity, loadedFrom])

  const toggle = useCallback((page: number) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(page)) next.delete(page)
      else next.add(page)
      onChange(toRuns(next).map(runText).join(', '))
      return next
    })
  }, [onChange])

  const runs = useMemo(() => toRuns(selected), [selected])
  const parts = runs.length

  if (!data || error) {
    return (
      <div className="flowPickerNote">
        <FileWarning size={14} />
        {error ?? 'These pages cannot be shown. You can still type ranges below.'}
      </div>
    )
  }

  return (
    <div className="flowPagePicker">
      <div className="flowPagePickerBar">
        <span className="flowPagePickerCount">
          {parts === 0
            ? `All ${item.pages} page${item.pages === 1 ? '' : 's'} in one file`
            : `${parts} file${parts === 1 ? '' : 's'} from ${selected.size} selected page${selected.size === 1 ? '' : 's'}`}
        </span>
        <button type="button" className="flowLinkBtn" onClick={() => { setSelected(new Set()); onChange('') }}>
          Clear
        </button>
        <button
          type="button"
          className="flowLinkBtn"
          onClick={() => {
            const all = new Set(Array.from({ length: item.pages }, (_, i) => i + 1))
            setSelected(all)
            onChange(toRuns(all).map(runText).join(', '))
          }}
        >
          Select all
        </button>
      </div>

      <div className="flowPageGrid" role="group" aria-label={`Pages of ${baseName(item.name)}`}>
        {rendering && <div className="flowPageLoading"><LoaderCircle size={18} className="spin" /> Rendering pages…</div>}
        {Array.from({ length: item.pages }, (_, i) => i + 1).map((page) => (
          <PageCell
            key={page}
            document={document}
            page={page}
            selected={selected.has(page)}
            part={runs.findIndex((r) => r.includes(page)) + 1}
            onToggle={() => toggle(page)}
          />
        ))}
      </div>

      <p className="flowPagePickerHelp">
        Tap the pages that go into each file. Consecutive pages become one file, and a gap starts a
        new one. Each run becomes one output document, in page order.
      </p>
    </div>
  )
}

interface PageCellProps {
  document: React.MutableRefObject<any>
  page: number
  selected: boolean
  /** Which output file this page belongs to; 0 when unselected. */
  part: number
  onToggle: () => void
}

function PageCell({ document, page, selected, part, onToggle }: PageCellProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')

  useEffect(() => {
    let cancelled = false
    async function render() {
      const doc = document.current
      if (!doc || !canvasRef.current) return
      try {
        setState('loading')
        const pdfPage = await doc.getPage(page)
        if (cancelled) return
        const viewport = pdfPage.getViewport({ scale: 0.3 })
        const canvas = canvasRef.current
        const context = canvas.getContext('2d')
        if (!context) return
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        await pdfPage.render({ canvas, canvasContext: context, viewport }).promise
        if (!cancelled) setState('ready')
        pdfPage.cleanup()
      } catch {
        if (!cancelled) setState('error')
      }
    }
    void render()
    return () => { cancelled = true }
  }, [page, document])

  return (
    <button
      type="button"
      className="flowPageCell"
      data-selected={selected ? 'true' : 'false'}
      data-part={part}
      data-state={state}
      onClick={onToggle}
      aria-pressed={selected}
      aria-label={`Page ${page}${selected ? ', selected' : ''}`}
    >
      {state === 'error' ? <FileWarning size={14} /> : <canvas ref={canvasRef} />}
      <span className="flowPageCellNum">{page}</span>
      {selected && <span className="flowPageCellBadge">{part}</span>}
    </button>
  )
}
