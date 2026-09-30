import { useRoute } from '../../hooks/useRoute'
import { useState, useRef } from 'react'
import { Download, ArrowRight } from 'lucide-react'
import { toast } from 'sonner'
import { convertDocument, ConversionType } from '../../services/pdfConvert'
import { download, formatBytes, buildZip } from '../../services/fileHelpers'
import { usePdfStore } from '../../store'
import { routeByPath } from '../../seo/routes'
import { EmptyState } from '../common/EmptyState'
import { SuccessScreen } from '../common/SuccessScreen'
import { ToolFooter } from '../common/ToolFooter'
import { Queue } from '../Queue'

const CONVERSION_OPTIONS: { id: ConversionType, label: string, desc: string, icon: string }[] = [
  { id: 'pdf_to_word', label: 'PDF to Word', desc: 'Convert PDF to editable DOCX', icon: '📝' },
  { id: 'pdf_to_excel', label: 'PDF to Excel', desc: 'Extract tables to XLSX', icon: '📊' },
  { id: 'pdf_to_ppt', label: 'PDF to PowerPoint', desc: 'Turn PDF into PPTX slides', icon: '📽️' },
  { id: 'ppt_to_pdf', label: 'PowerPoint to PDF', desc: 'Convert PPTX slides to PDF', icon: '📑' },
  { id: 'pdf_to_jpg', label: 'PDF to JPG', desc: 'Extract every page into an image', icon: '🖼️' },
  { id: 'pdf_to_html', label: 'PDF to HTML', desc: 'Convert to web page layout', icon: '🌐' },
  { id: 'pdf_to_text', label: 'PDF to Text', desc: 'Extract raw text only', icon: '📄' },
  { id: 'word_to_pdf', label: 'Word to PDF', desc: 'Make DOCX easy to read', icon: '📕' },
  { id: 'excel_to_pdf', label: 'Excel to PDF', desc: 'Make XLSX easy to read', icon: '📗' },
  { id: 'jpg_to_pdf', label: 'Image to PDF', desc: 'Convert JPG/PNG to PDF', icon: '📸' }
]

export function ConvertView() {
  const files = usePdfStore(s => s.files)
  const activeId = usePdfStore(s => s.activeId)
  const reset = usePdfStore(s => s.reset)
  const setTool = usePdfStore(s => s.setTool)
  const route = useRoute()
  const [working, setWorking] = useState(false)
  const [progress, setProgress] = useState(0)
  const [results, setResults] = useState<any[]>([])
  const [selectedType, setSelectedType] = useState<ConversionType>(
    (route.convertType as ConversionType | undefined) ?? 'pdf_to_word'
  )
  const abortControllerRef = useRef<AbortController | null>(null)
  
  const current = files.find((file) => file.id === activeId)

  async function handleConvert() {
    if (!files.length) return
    setWorking(true)
    setProgress(0)
    try {
      const allOutputs = []
      abortControllerRef.current = new AbortController()
      let i = 0
      for (const file of files) {
        if (abortControllerRef.current.signal.aborted) throw new Error('Aborted')
        const outputs = await convertDocument(file, selectedType, (p) => setProgress((i + p) / files.length), abortControllerRef.current.signal)
        allOutputs.push(...outputs)
        i++
      }
      setResults(allOutputs)
    } catch (e: any) {
      if (e.message !== 'Aborted') {
        console.error(e)
        toast.error('Conversion failed.')
      } else {
        toast.message('Conversion cancelled.')
      }
    } finally {
      setWorking(false)
      abortControllerRef.current = null
    }
  }

  async function handleDownload() {
    if (results.length === 1) {
      download(results[0].name, results[0].bytes, results[0].type)
    } else if (results.length > 1) {
      download('converted-files.zip', await buildZip(results.map((r) => ({ name: r.name, bytes: r.bytes }))), 'application/zip')
    }
  }

  if (results.length > 0) {
    return (
      <SuccessScreen
        outputs={results}
        title="Conversion Complete!"
        description={`Your ${files.length > 1 ? 'files have' : 'file has'} been successfully converted.`}
        actions={
          <>
            <button className="secondary" onClick={() => { setResults([]); reset() }}>Convert Another</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="primary" onClick={handleDownload}>
              <Download size={18} /> {results.length > 1 ? 'Download ZIP' : 'Download File'}
            </button>
          </>
        }
      />
    )
  }

  if (!current) {
    return (
      <EmptyState 
        title="Convert Formats"
        description="Convert Word, Excel, PowerPoint and images to PDF or vice versa directly in your browser."
      />
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-split-2">
        <Queue files={files} activeId={activeId} />
        <div className="workspace-scroll">
          <div className="viewerTop" style={{ marginBottom: 'var(--space-10)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 'var(--space-5)' }}>
            <div style={{ minWidth: 0 }}>
              <span className="eyebrow">{files.length > 1 ? 'ACTIVE DOCUMENT' : 'DOCUMENT'}</span>
              <h2 className="clamp-2">{current.name}</h2>
            </div>
            <span className="pageCount">{files.length > 1 ? `+${files.length - 1} more` : formatBytes(current.size)}</span>
          </div>
          
          <h3>Select Conversion Format</h3>
        <div className="conversion-grid">
          {CONVERSION_OPTIONS.map(opt => (
            <button
              key={opt.id}
              onClick={() => setSelectedType(opt.id)}
              className={`conversion-option ${selectedType === opt.id ? 'active' : ''}`}
            >
              <div className="conversion-option-icon">{opt.icon}</div>
              <div>
                <strong className="conversion-option-label">{opt.label}</strong>
                <small className="conversion-option-desc">{opt.desc}</small>
              </div>
            </button>
          ))}
        </div>
        </div>
      </div>

      <ToolFooter
        onClear={reset}
        onProcess={handleConvert}
        isProcessing={working}
        processLabel={working ? `Converting... ${Math.round(progress * 100)}%` : 'Convert Document'}
        processIcon={<ArrowRight size={18} />}
        processDisabled={!files.length}
        progress={progress}
        onCancel={() => abortControllerRef.current?.abort()}
      />
    </div>
  )
}
