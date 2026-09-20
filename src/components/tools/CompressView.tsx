import { useRef, useState } from 'react'
import { Download, Minimize2, FileText, ArrowRight, Shield, Zap, Flame, Gauge } from 'lucide-react'
import { toast } from 'sonner'
import { download, formatBytes, buildZip } from '../../services/fileHelpers'
import { compressPdf, CompressionLevel } from '../../services/pdfCompression'
import { forgetPreview } from '../../services/previewCache'
import { usePdfStore } from '../../store'
import { Queue } from '../Queue'
import { EmptyState } from '../common/EmptyState'
import { SuccessScreen } from '../common/SuccessScreen'
import { ToolFooter } from '../common/ToolFooter'
import type { PdfFile } from '../../types'

// No fabricated reduction estimates: actual size is measured after compression.
const LEVEL_META: Record<CompressionLevel, { title: string; desc: string; icon: React.ReactNode; color: string }> = {
  lossless: {
    title: 'Lossless',
    desc: 'Rebuilds the PDF structure and object streams. Images and quality are untouched.',
    icon: <Shield size={18} />,
    color: 'var(--color-success, #22c55e)'
  },
  recommended: {
    title: 'Recommended',
    desc: 'Downsamples oversized images and recompresses them at high quality.',
    icon: <Zap size={18} />,
    color: 'var(--color-accent, #f43f5e)'
  },
  strong: {
    title: 'Strong',
    desc: 'Stronger downsampling and JPEG quality for noticeably smaller scans.',
    icon: <Gauge size={18} />,
    color: 'var(--color-warning, #f59e0b)'
  },
  extreme: {
    title: 'Extreme',
    desc: 'Maximum reduction for scanned documents. Lowest image quality.',
    icon: <Flame size={18} />,
    color: 'var(--color-danger, #ef4444)'
  }
}

const LEVEL_ORDER: CompressionLevel[] = ['lossless', 'recommended', 'strong', 'extreme']
const LEVEL_SHORT: Record<CompressionLevel, string> = {
  lossless: 'Lossless',
  recommended: 'Rec.',
  strong: 'Strong',
  extreme: 'Extreme'
}

function CompressOptions({
  current,
  level,
  setLevel
}: {
  current: PdfFile | undefined,
  level: CompressionLevel,
  setLevel: (l: CompressionLevel) => void
}) {
  if (!current) return null

  return (
    <aside className="compress-aside">
      <div className="panelHeading">
        <span>COMPRESSION LEVEL</span>
      </div>

      <div className="compression-options">
        {LEVEL_ORDER.map(opt => {
          const meta = LEVEL_META[opt]
          const active = level === opt
          return (
            <label
              key={opt}
              className={`compression-option ${active ? 'active' : ''}`}
            >
              <div className="compression-radio">{active && <span />}</div>
              <div className="compression-icon" style={{ color: active ? meta.color : 'var(--text-secondary)' }}>
                {meta.icon}
              </div>
              <div className="compression-body">
                <div className="compression-title-row">
                  <div className="compression-title">{meta.title}</div>
                </div>
                <div className="compression-desc">{meta.desc}</div>
              </div>
              <input
                type="radio"
                name="compression"
                checked={active}
                onChange={() => setLevel(opt)}
                style={{ display: 'none' }}
              />
            </label>
          )
        })}
      </div>

      <div className="preview compress-preview">
        <span>OUTPUT PREVIEW</span>
        <div className="preview-card">
          <div className="preview-icon">
            <FileText size={28} strokeWidth={1.5} />
          </div>
          <div className="preview-body">
            <div className="preview-name">
              {current.name.replace(/\.pdf$/i, '')}_compressed.pdf
            </div>
            <div className="preview-sizes">
              <span className="preview-original">{formatBytes(current.size)}</span>
              <ArrowRight size={14} className="preview-arrow" />
              <span className="preview-estimate">measured after compression</span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  )
}

export function CompressView() {
  const files = usePdfStore(s => s.files)
  const activeId = usePdfStore(s => s.activeId)
  const results = usePdfStore(s => s.results)
  const setStatus = usePdfStore(s => s.setStatus)
  const setResults = usePdfStore(s => s.setResults)
  const reset = usePdfStore(s => s.reset)
  const setTool = usePdfStore(s => s.setTool)
  const [working, setWorking] = useState(false)
  const [progress, setProgress] = useState<number | undefined>(undefined)
  const abortControllerRef = useRef<AbortController | null>(null)

  const [levels, setLevels] = useState<Record<string, CompressionLevel>>({})
  const [noImprovement, setNoImprovement] = useState(false)

  const getLevel = (id: string): CompressionLevel => levels[id] ?? 'recommended'
  const setFileLevel = (id: string, lvl: CompressionLevel) => setLevels(prev => ({ ...prev, [id]: lvl }))

  const current = files.find((file) => file.id === activeId)


  async function processAll() {
    if (!files.length) return toast.error('Add at least one PDF first.')
    setWorking(true)
    const output = []
    let i = 0
    let failed = 0
    abortControllerRef.current = new AbortController()
    for (const file of files) {
      if (abortControllerRef.current.signal.aborted) break
      try {
        setStatus(file.id, 'processing')
        // Per-file compression level
        const result = await compressPdf(file, getLevel(file.id), (p) => setProgress((i + p) / files.length), abortControllerRef.current.signal)
        output.push(...result)
        setStatus(file.id, 'done')
      } catch (err: any) {
        if (err.message === 'Aborted') {
          setStatus(file.id, 'ready')
          break
        }
        failed++
        console.error('Compression failed for', file.name, err)
        setStatus(file.id, 'error')
        const message = String(err?.message ?? '')
        toast.error(/password|encrypt/i.test(message) ? message : `Could not compress ${file.name}.`)
      }
      i++
    }

    if (abortControllerRef.current.signal.aborted) {
      toast.message('Compression cancelled.')
    } else if (output.length > 0) {
      setNoImprovement(output.every(r => r.noImprovement))
      setResults(output)
      if (failed > 0) {
        toast.error(`${failed} file(s) could not be compressed.`)
      }
    } else if (failed > 0) {
      toast.error('None of the PDFs could be compressed.', { action: { label: 'Try Again', onClick: processAll } })
    }

    setWorking(false)
    setProgress(undefined)
    abortControllerRef.current = null
  }

  async function downloadAll() {
    if (!results.length) return toast.message('Compress your PDFs first.')
    if (results.length === 1) {
       return download(results[0].name, results[0].bytes)
    }
    download('compressed-pdfs.zip', await buildZip(results.map((result) => ({ name: result.name, bytes: result.bytes }))), 'application/zip')
  }

  function startOver() {
    files.forEach((file) => forgetPreview(file.file))
    setNoImprovement(false)
    reset()
  }

  if (results.length > 0) {
    const totalOriginal = results.reduce((sum, r) => sum + (r.originalSize ?? 0), 0)
    const totalFinal = results.reduce((sum, r) => sum + r.bytes.length, 0)
    const totalReduction = totalOriginal > 0 ? Math.max(0, (1 - totalFinal / totalOriginal) * 100) : 0

    return (
      <SuccessScreen
        title={noImprovement ? 'Already Well Compressed' : 'Compression Complete!'}
        description={noImprovement
          ? 'Every applicable strategy was tried on these files. Further reduction would cost more quality than it saves, so the originals are ready to download.'
          : 'Your PDFs have been successfully compressed.'}
        actions={
          <>
            <button className="secondary" onClick={() => setResults([])}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResults([]); startOver(); }}>Compress Another</button>
            <button className="primary" onClick={downloadAll}>
              <Download size={18} style={{ marginRight: 8 }} /> Download
            </button>
          </>
        }
      >
        <div className="compress-result-summary">
          {results.map((r) => {
            const before = r.originalSize ?? 0
            const after = r.bytes.length
            const reduction = before > 0 ? Math.max(0, (1 - after / before) * 100) : 0
            return (
              <div
                key={r.id}
                className="compress-result-row"
                title={r.strategy && r.strategy !== 'none' ? `Method: ${r.strategy}${r.imageCount ? ` · ${r.imageCount} image(s) recompressed` : ''}` : undefined}
              >
                <span className="clamp-1 compress-result-name">{r.name.replace(/\.pdf$/i, '')}</span>
                <span className="compress-result-sizes">
                  <span className="preview-original">{formatBytes(before)}</span>
                  <ArrowRight size={14} className="preview-arrow" />
                  <span className="preview-estimate">{formatBytes(after)}</span>
                </span>
                <span
                  className="compress-result-badge"
                  style={{ background: reduction > 0 ? 'var(--color-success, #22c55e)' : 'var(--text-muted)' }}
                >
                  {reduction > 0 ? `-${reduction.toFixed(1)}%` : 'No reduction'}
                </span>
              </div>
            )
          })}
          {results.length > 1 && (
            <div className="compress-result-total">
              <span>Total</span>
              <span>
                {formatBytes(totalOriginal)} → {formatBytes(totalFinal)}
                {totalReduction > 0 && ` · -${totalReduction.toFixed(1)}%`}
              </span>
            </div>
          )}
        </div>
      </SuccessScreen>
    )
  }

  if (!files.length) {
    return (
      <EmptyState 
        title="Compress PDF"
        description="Reduce file size while optimizing for maximal PDF quality."
      />
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-split-2">
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <Queue
            files={files}
            activeId={activeId}
            renderFileMeta={(file) => (
              <div className="queue-level-select" role="radiogroup" aria-label={`Compression level for ${file.name}`}>
                {LEVEL_ORDER.map(lvl => (
                  <button
                    key={lvl}
                    type="button"
                    className={`queue-level-btn ${getLevel(file.id) === lvl ? 'active' : ''}`}
                    onClick={() => setFileLevel(file.id, lvl)}
                    aria-pressed={getLevel(file.id) === lvl}
                    title={LEVEL_META[lvl].title}
                  >
                    {LEVEL_SHORT[lvl]}
                  </button>
                ))}
              </div>
            )}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', width: '100%', padding: 'var(--space-10)' }}>
          <div className="card" style={{ width: '100%', maxWidth: '400px', padding: 0, overflow: 'hidden' }}>
            <CompressOptions
              current={current}
              level={current ? getLevel(current.id) : 'recommended'}
              setLevel={(l) => { if (current) setFileLevel(current.id, l) }}
            />
          </div>
        </div>
      </div>
      <ToolFooter
        onClear={() => { setResults([]); setNoImprovement(false) }}
        onProcess={processAll}
        isProcessing={working}
        processLabel={progress !== undefined ? `Compressing... ${Math.round(progress * 100)}%` : "Compress PDFs"}
        processIcon={<Minimize2 size={18} />}
        processDisabled={!files.length}
        progress={progress}
        onCancel={() => abortControllerRef.current?.abort()}
      />
    </div>
  )
}
