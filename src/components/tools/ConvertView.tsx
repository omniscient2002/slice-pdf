import { useState } from 'react'
import { Download, FileType2, LoaderCircle, Check, ArrowRight } from 'lucide-react'
import { toast } from 'sonner'
import { convertDocument, ConversionType } from '../../services/pdfConvert'
import { download } from '../../services/fileHelpers'
import { usePdfStore } from '../../store'
import { Upload } from '../Upload'
import { Queue } from '../Queue'
import JSZip from 'jszip'

const CONVERSION_OPTIONS: { id: ConversionType, label: string, desc: string, icon: string }[] = [
  { id: 'pdf_to_word', label: 'PDF to Word', desc: 'Convert PDF to editable DOCX', icon: '📝' },
  { id: 'pdf_to_excel', label: 'PDF to Excel', desc: 'Extract tables to XLSX', icon: '📊' },
  { id: 'pdf_to_ppt', label: 'PDF to PowerPoint', desc: 'Turn PDF into PPTX slides', icon: '📽️' },
  { id: 'pdf_to_jpg', label: 'PDF to JPG', desc: 'Extract every page into an image', icon: '🖼️' },
  { id: 'pdf_to_html', label: 'PDF to HTML', desc: 'Convert to web page layout', icon: '🌐' },
  { id: 'pdf_to_text', label: 'PDF to Text', desc: 'Extract raw text only', icon: '📄' },
  { id: 'word_to_pdf', label: 'Word to PDF', desc: 'Make DOCX easy to read', icon: '📕' },
  { id: 'excel_to_pdf', label: 'Excel to PDF', desc: 'Make XLSX easy to read', icon: '📗' },
  { id: 'jpg_to_pdf', label: 'Image to PDF', desc: 'Convert JPG/PNG to PDF', icon: '📸' }
]

export function ConvertView() {
  const { files, activeId, reset, setTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [progress, setProgress] = useState(0)
  const [results, setResults] = useState<any[]>([])
  const [selectedType, setSelectedType] = useState<ConversionType>('pdf_to_word')
  
  const current = files.find((file) => file.id === activeId)

  async function handleConvert() {
    if (!files.length) return
    setWorking(true)
    setProgress(0)
    try {
      const allOutputs = []
      let i = 0
      for (const file of files) {
        const outputs = await convertDocument(file, selectedType, (p) => setProgress((i + p) / files.length))
        allOutputs.push(...outputs)
        i++
      }
      setResults(allOutputs)
    } catch (e) {
      console.error(e)
      toast.error('Conversion failed.')
    } finally {
      setWorking(false)
    }
  }

  async function handleDownload() {
    if (results.length === 1) {
      download(results[0].name, results[0].bytes, results[0].type)
    } else if (results.length > 1) {
      const zip = new JSZip()
      results.forEach((r) => zip.file(r.name, r.bytes))
      download('converted-files.zip', new Uint8Array(await zip.generateAsync({ type: 'uint8array' })), 'application/zip')
    }
  }

  if (results.length > 0) {
    return (
      <div className="toolEmptyState">
        <div className="toolHero">
          <div className="success-icon-container">
            <Check size={32} className="success-tick" />
          </div>
          <h2>Conversion Complete!</h2>
          <p>Your {files.length > 1 ? 'files have' : 'file has'} been successfully converted.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32 }}>
            <button className="secondary" onClick={() => setResults([])}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResults([]) }}>Convert Another</button>
            <button className="primary" onClick={handleDownload}>
              <Download size={18} style={{ marginRight: 8 }} /> 
              {results.length > 1 ? 'Download ZIP' : 'Download File'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!current) {
    return (
      <div className="toolEmptyState">
        <div className="toolHero">
          <h2>Convert Formats</h2>
          <p>Convert Word, Excel, PowerPoint and images to PDF or vice versa directly in your browser.</p>
          <Upload />
        </div>
      </div>
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-split-2">
        <Queue files={files} activeId={activeId} />
        <div className="workspace-scroll">
          <div className="viewerTop" style={{ marginBottom: 40, borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: 20 }}>
            <div style={{ minWidth: 0 }}>
              <span className="eyebrow">{files.length > 1 ? 'ACTIVE DOCUMENT' : 'DOCUMENT'}</span>
              <h2 className="clamp-2">{current.name}</h2>
            </div>
            <span className="pageCount">{files.length > 1 ? `+${files.length - 1} more` : `${(current.size / 1024 / 1024).toFixed(2)} MB`}</span>
          </div>
          
          <h3 style={{ marginBottom: 20 }}>Select Conversion Format</h3>
        <div className="conversionGrid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
          {CONVERSION_OPTIONS.map(opt => (
            <button
              key={opt.id}
              onClick={() => setSelectedType(opt.id)}
              style={{
                display: 'flex', alignItems: 'center', gap: 16, padding: '20px', 
                background: selectedType === opt.id ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
                border: `1px solid ${selectedType === opt.id ? 'var(--accent-primary)' : 'var(--border-strong)'}`,
                borderRadius: 'var(--radius)', textAlign: 'left',
                boxShadow: selectedType === opt.id ? 'inset 4px 0 #6366f1' : 'none'
              }}
            >
              <div style={{ fontSize: 24 }}>{opt.icon}</div>
              <div>
                <strong style={{ display: 'block', marginBottom: 4 }}>{opt.label}</strong>
                <small style={{ color: 'var(--text-secondary)' }}>{opt.desc}</small>
              </div>
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 12, marginTop: 40, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button className="secondary" onClick={() => reset()}>Clear file</button>
        </div>
        </div>
      </div>

      <footer className="toolFooter" style={{ justifyContent: 'center' }}>
        <div className="footerActions" style={{ width: '100%', justifyContent: 'center' }}>
          <button className="primary" onClick={handleConvert} disabled={working}>
            {working ? <LoaderCircle className="spin" /> : <ArrowRight />}
            {working ? `Converting... ${Math.round(progress * 100)}%` : 'Convert File'}
          </button>
        </div>
      </footer>
    </div>
  )
}
