import { useState, useRef } from 'react'
import { Camera, Download, LoaderCircle, Check, Settings2, Trash2, Upload } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { toast } from 'sonner'
import { performOcr } from '../../services/pdfOcr'
import { download, readPdfFromBytes } from '../../services/fileHelpers'
import { usePdfStore } from '../../store'
import type { ScannedPage, ProcessedOutput, PdfFile } from '../../types'
import { useDocumentScanner } from '../../hooks/useDocumentScanner'
import { SuccessScreen } from '../common/SuccessScreen'

export function ScanOcrView() {
  const { setTool, add, navigateTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [progressMsg, setProgressMsg] = useState('')
  const [result, setResult] = useState<ProcessedOutput | null>(null)
  const [pages, setPages] = useState<ScannedPage[]>([])
  const [language, setLanguage] = useState('eng')
  const { scan } = useDocumentScanner()

  const LANGUAGES = [
    { code: 'eng', label: 'English' },
    { code: 'spa', label: 'Spanish' },
    { code: 'fra', label: 'French' }
  ]

  const fileInputRef = useRef<HTMLInputElement>(null)

  async function captureNativeFrame() {
    try {
      const { images, cancelled, unsupported } = await scan(24)
      if (unsupported) {
        // On web, fall back to the device file picker so users can still import scanned photos
        fileInputRef.current?.click()
        return
      }
      if (cancelled) return
      if (images.length > 0) {
        const newPages = images.map(imageData => ({
          id: crypto.randomUUID(),
          imageData
        }))
        setPages(prev => [...prev, ...newPages])
        toast.success(`Scanned ${images.length} page(s)!`)
      }
    } catch (e: any) {
      console.error('Camera error:', e)
      toast.error('Could not open camera. ' + (e?.message || 'Unknown error'))
    }
  }

  async function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length === 0) return

    const images: ScannedPage[] = []
    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        toast.error(`"${file.name}" is not an image.`)
        continue
      }
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onloadend = () => resolve(reader.result as string)
          reader.onerror = reject
          reader.readAsDataURL(file)
        })
        images.push({ id: crypto.randomUUID(), imageData: dataUrl })
      } catch {
        toast.error(`Could not read ${file.name}.`)
      }
    }

    if (images.length > 0) {
      setPages(prev => [...prev, ...images])
      toast.success(`Added ${images.length} photo(s).`)
    }
  }

  function removePage(id: string) {
    setPages(prev => prev.filter(p => p.id !== id))
  }

  async function processOcrDocument() {
    if (pages.length === 0) return toast.error('Capture at least one page.')
    setWorking(true)
    try {
      const output = await performOcr(pages, language, (status, p) => {
        setProgressMsg(`${status} (${Math.round(p * 100)}%)`)
      })

      const exactBytes = output.bytes.slice()
      const pdfFile = new File([exactBytes as any], output.name, { type: 'application/pdf' })
      add([{ id: output.id, file: pdfFile, name: output.name, pages: pages.length, size: pdfFile.size, status: 'ready', bytes: exactBytes.buffer as ArrayBuffer }])

      setResult(output)
      toast.success('Searchable PDF added to your queue!')
    } catch (e) {
      console.error(e)
      toast.error(`Failed to generate PDF: ${e instanceof Error ? e.message : 'Unknown error'}`)
    } finally {
      setWorking(false)
      setProgressMsg('')
    }
  }

  async function processFastDocument() {
    if (pages.length === 0) return toast.error('Capture at least one page.')
    setWorking(true)
    setProgressMsg('Generating Fast PDF...')
    try {
      const { PDFDocument } = await import('pdf-lib')
      const pdf = await PDFDocument.create()

      for (let i = 0; i < pages.length; i++) {
        const pageData = pages[i]
        const base64Data = pageData.imageData.split(',')[1]

        let image;
        if (pageData.imageData.startsWith('data:image/jpeg') || pageData.imageData.startsWith('data:image/jpg')) {
          image = await pdf.embedJpg(base64Data)
        } else {
          image = await pdf.embedPng(base64Data)
        }

        const page = pdf.addPage([image.width, image.height])
        page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
      }

      const bytes = await pdf.save()
      const output = {
        id: crypto.randomUUID(),
        name: `Scanned_Fast_${Date.now()}.pdf`,
        bytes,
        type: 'application/pdf'
      }

      const exactBytes = bytes.slice()
      const pdfFile = new File([exactBytes as any], output.name, { type: 'application/pdf' })
      add([{ id: output.id, file: pdfFile, name: output.name, pages: pages.length, size: pdfFile.size, status: 'ready', bytes: exactBytes.buffer as ArrayBuffer }])

      setResult(output)
      toast.success('Fast PDF added to your queue!')
    } catch (e) {
      console.error(e)
      toast.error('Failed to generate PDF')
    } finally {
      setWorking(false)
      setProgressMsg('')
    }
  }

  if (result) {
    return (
      <SuccessScreen 
        title="Document Scanned!"
        description="Your PDF is ready and has been automatically added to your queue."
        actions={
          <>
            <button className="primary" onClick={() => navigateTool('split')}>← Go to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResult(null); setPages([]) }}>Scan Another</button>
            <button className="secondary" onClick={() => download(result.name, result.bytes, result.type)}>
              <Download size={18} style={{ marginRight: 8 }} /> Download Directly
            </button>
          </>
        }
      />
    )
  }

  return (
    <div className="toolWorkspace" style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>

      <div style={{ flex: 1, padding: 20, overflowY: 'auto', background: 'var(--bg-base)', display: 'flex', flexDirection: 'column' }}>

        {pages.length === 0 ? (
          <div className="scan-empty-state">
            <Camera size={48} opacity={0.3} style={{ marginBottom: 16 }} />
            <p style={{ margin: 0, fontSize: 16 }}>No pages scanned yet.</p>
            <p style={{ fontSize: 13, opacity: 0.7 }}>Tap the button below to start scanning.</p>
          </div>
        ) : (
          <div className="scan-grid">
            {pages.map((page, i) => (
              <div key={page.id} className="scan-page-card">
                <div style={{ aspectRatio: '3/4', width: '100%' }}>
                  <img src={page.imageData} alt={`Page ${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
                <div className="scan-page-footer">
                  Page {i + 1}
                </div>
                <button
                  onClick={() => removePage(page.id)}
                  className="scan-page-remove"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

      </div>

      <div className="scan-actions-container">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleFilePick}
          style={{ display: 'none' }}
        />
        <button
          className="primary"
          onClick={captureNativeFrame}
          style={{ width: '100%', padding: '16px', fontSize: 16, borderRadius: 'var(--radius-lg)' }}
          disabled={working}
        >
          <Camera size={20} />
          {pages.length === 0
            ? (Capacitor.isNativePlatform() ? 'Open Camera' : 'Add Photos')
            : (Capacitor.isNativePlatform() ? 'Scan Another Page' : 'Add More Photos')}
        </button>

        {pages.length > 0 && (
          <>
            <label style={{ display: 'flex', alignItems: 'center', gap: 12, color: 'var(--text-secondary)', fontSize: 'var(--font-sm)' }}>
              OCR language:
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                disabled={working}
                style={{
                  background: 'var(--bg-elevated)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '8px 12px',
                  fontSize: 'var(--font-sm)'
                }}
              >
                {LANGUAGES.map(lang => (
                  <option key={lang.code} value={lang.code}>{lang.label}</option>
                ))}
              </select>
            </label>

            <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
              <button className="primary" onClick={processFastDocument} disabled={working} style={{ flex: 1 }}>
                {working ? <LoaderCircle className="spin" /> : <Check />}
                {working ? (progressMsg || 'Processing...') : 'Generate PDF (Fast)'}
              </button>
              <button className="secondary" onClick={processOcrDocument} disabled={working} style={{ flex: 1 }}>
                {working ? <LoaderCircle className="spin" /> : <Settings2 />}
                OCR Text (Slower)
              </button>
            </div>
          </>
        )}
      </div>

    </div>
  )
}
