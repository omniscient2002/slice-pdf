import { useEffect, useState } from 'react'
import {
  ShieldCheck, AlertTriangle, ShieldAlert, Info, FileWarning,
  Download, LoaderCircle
} from 'lucide-react'
import { toast } from 'sonner'
import { usePdfStore } from '../../store'
import { inspectPdf, type SafetyReport } from '../../services/pdfSafety'
import { setPdfMetadata } from '../../services/pdfMeta'
import { download, formatBytes } from '../../services/fileHelpers'
import { EmptyState } from '../common/EmptyState'
import { useMascotStore } from '../../mascot'

const ICON = { clean: ShieldCheck, caution: ShieldAlert, danger: FileWarning } as const

function RiskBanner({ report }: { report: SafetyReport }) {
  const Icon = ICON[report.risk]
  return (
    <div className={`safetyVerdict safetyVerdict_${report.risk}`} role="status">
      <Icon size={28} />
      <div>
        <h3>{report.verdict}</h3>
        <p>
          {report.risk === 'danger'
            ? 'This file contains something that can act on your computer. Read the findings below before opening it.'
            : report.risk === 'caution'
              ? 'Nothing actively malicious was found, but there are things worth knowing before you open or forward it.'
              : 'No scripts, no external calls, no attachments and no unusual font embedding were found.'}
        </p>
      </div>
    </div>
  )
}

function Facts({ report }: { report: SafetyReport }) {
  const rows: [string, string][] = [
    ['Pages', String(report.pageCount)],
    ['Size', formatBytes(report.sizeBytes)],
    ['Text', report.encrypted ? 'Encrypted — not inspected' : report.hasTextLayer ? `${report.wordCount.toLocaleString()} words` : 'None (a scan)'],
    ['Fonts', report.fonts.length ? `${report.fonts.length} (${report.fonts.filter((f) => !f.embedded).length} not embedded)` : 'None found'],
    ['External addresses', report.externalUrls.length ? String(report.externalUrls.length) : 'None'],
    ['Author', report.author || 'Not set'],
    ['Created by', report.creator || 'Not set'],
    ['Producer', report.producer || 'Not set']
  ]
  return (
    <dl className="safetyFacts">
      {rows.map(([k, v]) => (
        <div key={k} className="safetyFact">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

export function SafetyView() {
  const files = usePdfStore((s) => s.files)
  const activeId = usePdfStore((s) => s.activeId)
  const emit = useMascotStore((s) => s.setEnabled) // keep mascot store imported safely
  void emit

  const [report, setReport] = useState<SafetyReport | null>(null)
  const [busy, setBusy] = useState(false)
  const [cleaning, setCleaning] = useState(false)

  const file = files.find((f) => f.id === activeId) ?? files[0]

  useEffect(() => {
    let cancelled = false
    if (!file) {
      setReport(null)
      return
    }
    setBusy(true)
    setReport(null)
    inspectPdf(file)
      .then((r) => { if (!cancelled) setReport(r) })
      .catch(() => { if (!cancelled) toast.error('This file could not be inspected.') })
      .finally(() => { if (!cancelled) setBusy(false) })
    return () => { cancelled = true }
  }, [file])

  async function cleanMetadata() {
    if (!file) return
    setCleaning(true)
    try {
      const [out] = await setPdfMetadata(file, {
        title: '', author: '', subject: '', keywords: '', creator: '', producer: ''
      })
      await download(out.name, out.bytes, 'application/pdf')
      toast.success('Saved a copy with the document properties cleared.')
    } catch (e: any) {
      toast.error(e?.message || 'Could not clean this file.')
    } finally {
      setCleaning(false)
    }
  }

  if (!files.length) {
    return (
      <EmptyState
        title="PDF safety check"
        description="Find out what a PDF really does before you open it — scripts, external calls, attachments and hidden metadata. Everything is checked on your device."
      />
    )
  }

  return (
    <div className="safetyView">
      <div className="safetyInner">
        {busy && (
          <div className="safetyBusy">
            <LoaderCircle className="spin" size={20} /> Inspecting {file?.name}…
          </div>
        )}

        {report && !busy && (
          <>
            <div className="safetyHeader">
              <h2>Safety report</h2>
              <p className="safetyFilename">{report.fileName}</p>
            </div>

            <RiskBanner report={report} />

            {report.findings.length > 0 && (
              <ul className="safetyFindings">
                {report.findings.map((f) => (
                  <li key={f.id} className={`safetyFinding safetyFinding_${f.severity}`}>
                    {f.severity === 'info'
                      ? <Info size={16} />
                      : f.severity === 'caution'
                        ? <AlertTriangle size={16} />
                        : <FileWarning size={16} />}
                    <div>
                      <strong>{f.title}</strong>
                      <p>{f.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {report.externalUrls.length > 0 && (
              <div className="safetyUrls">
                <h3>Addresses this file contacts</h3>
                <ul>
                  {report.externalUrls.map((u) => <li key={u}>{u}</li>)}
                </ul>
              </div>
            )}

            <h3 className="safetySectionTitle">What is inside</h3>
            <Facts report={report} />

            <div className="safetyActions">
              <button className="primary" onClick={cleanMetadata} disabled={cleaning}>
                {cleaning ? <LoaderCircle className="spin" size={16} /> : <Download size={16} />}
                Save a copy with properties cleared
              </button>
            </div>

            <p className="safetyDisclaimer">
              Clearing properties only removes author and software details. It does{' '}
              <strong>not</strong> remove scripts or external references — if this file shows
              anything above marked dangerous, the safe answer is to ask the sender for a clean
              copy, or open it in a viewer with scripting switched off.
            </p>
          </>
        )}
      </div>
    </div>
  )
}
