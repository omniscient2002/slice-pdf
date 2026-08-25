import { useState, useRef, useEffect } from 'react'
import { Camera, Download, LoaderCircle, Check, Settings2, Trash2, Upload, X, RotateCw, ChevronLeft, ChevronRight } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { Capacitor } from '@capacitor/core'
import { toast } from 'sonner'
import { performOcr } from '../../services/pdfOcr'
import { download } from '../../services/fileHelpers'
import { usePdfStore } from '../../store'
import type { ScannedPage, ProcessedOutput } from '../../types'
import { useDocumentScanner } from '../../hooks/useDocumentScanner'
import { SuccessScreen } from '../common/SuccessScreen'
import {
  ScanFilter,
  Quad,
  videoFrameToCanvas,
  detectDocumentQuad,
  cropPerspective,
  enhanceScan,
  canvasToDataUrl
} from '../../services/documentScan'

const FILTERS: { id: ScanFilter; label: string }[] = [
  { id: 'magic', label: 'Magic' },
  { id: 'color', label: 'Color' },
  { id: 'grayscale', label: 'Gray' },
  { id: 'bw', label: 'B&W' },
]

export function ScanOcrView() {
  const { setTool, add, navigateTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [progressMsg, setProgressMsg] = useState('')
  const [result, setResult] = useState<ProcessedOutput | null>(null)
  const [pages, setPages] = useState<ScannedPage[]>([])
  const [language, setLanguage] = useState('eng')
  const { scan } = useDocumentScanner()

  const [filter, setFilter] = useState<ScanFilter>('magic')
  const [cameraOpen, setCameraOpen] = useState(false)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [flash, setFlash] = useState(false)
  const [detectedQuad, setDetectedQuad] = useState<Quad | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const feedRef = useRef<HTMLDivElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const detectTimerRef = useRef<number | null>(null)
  const lastQuadRef = useRef<Quad | null>(null)

  const LANGUAGES = [
    { code: 'eng', label: 'English' },
    { code: 'spa', label: 'Spanish' },
    { code: 'fra', label: 'French' }
  ]

  async function captureNativeFrame() {
    try {
      const { images, cancelled, unsupported } = await scan(24)
      if (unsupported) {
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

  async function openWebCamera() {
    setCameraError(null)
    setDetectedQuad(null)
    setCameraOpen(true)
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }
      })
      setStream(s)
      streamRef.current = s
    } catch (err: any) {
      console.error('Camera error:', err)
      setCameraError(err?.name === 'NotAllowedError' ? 'Camera permission was denied.' : 'No camera available on this device.')
    }
  }

  function closeWebCamera() {
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    if (detectTimerRef.current) clearTimeout(detectTimerRef.current)
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop())
      streamRef.current = null
    }
    setStream(null)
    setDetectedQuad(null)
    setCameraOpen(false)
  }

  function addCapturedPage(frame: HTMLCanvasElement, quad: Quad | null) {
    let processed = quad ? cropPerspective(frame, quad) : frame
    processed = enhanceScan(processed, filter)
    const dataUrl = canvasToDataUrl(processed)
    setPages(prev => [...prev, { id: crypto.randomUUID(), imageData: dataUrl }])

    setFlash(true)
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    flashTimerRef.current = setTimeout(() => setFlash(false), 200)
    toast.success('Page captured')
  }

  function captureFromVideo() {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const frame = videoFrameToCanvas(video)
    const quad = lastQuadRef.current ?? detectDocumentQuad(frame)
    addCapturedPage(frame, quad)
  }

  function mapQuadToDisplay(quad: Quad, video: HTMLVideoElement, feed: HTMLElement): Quad {
    const vidW = video.videoWidth
    const vidH = video.videoHeight
    const elemW = feed.clientWidth
    const elemH = feed.clientHeight
    const scale = Math.max(elemW / vidW, elemH / vidH)
    const ox = (elemW - vidW * scale) / 2
    const oy = (elemH - vidH * scale) / 2
    const m = (p: { x: number; y: number }) => ({ x: p.x * scale + ox, y: p.y * scale + oy })
    return { tl: m(quad.tl), tr: m(quad.tr), br: m(quad.br), bl: m(quad.bl) }
  }

  useEffect(() => {
    if (stream && videoRef.current) {
      videoRef.current.srcObject = stream
    }
  }, [stream])

  useEffect(() => {
    if (!cameraOpen || !stream) return

    const tick = () => {
      const video = videoRef.current
      const feed = feedRef.current
      if (!video || !video.videoWidth || !feed) {
        detectTimerRef.current = window.setTimeout(tick, 220)
        return
      }

      const maxSide = 360
      const scale = maxSide / Math.max(video.videoWidth, video.videoHeight)
      const cw = Math.max(1, Math.round(video.videoWidth * scale))
      const ch = Math.max(1, Math.round(video.videoHeight * scale))
      const c = document.createElement('canvas')
      c.width = cw
      c.height = ch
      c.getContext('2d', { willReadFrequently: true })!.drawImage(video, 0, 0, cw, ch)

      const quadSmall = detectDocumentQuad(c)
      if (quadSmall) {
        const fullScale = video.videoWidth / cw
        const m = (p: { x: number; y: number }) => ({ x: p.x * fullScale, y: p.y * fullScale })
        const fullQuad: Quad = {
          tl: m(quadSmall.tl), tr: m(quadSmall.tr), br: m(quadSmall.br), bl: m(quadSmall.bl)
        }
        lastQuadRef.current = fullQuad
        setDetectedQuad(mapQuadToDisplay(fullQuad, video, feed))
      } else {
        setDetectedQuad(null)
      }

      detectTimerRef.current = window.setTimeout(tick, 220)
    }

    detectTimerRef.current = window.setTimeout(tick, 220)
    return () => {
      if (detectTimerRef.current) clearTimeout(detectTimerRef.current)
    }
  }, [cameraOpen, stream, filter])

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
      if (detectTimerRef.current) clearTimeout(detectTimerRef.current)
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop())
      }
    }
  }, [])

  function removePage(id: string) {
    setPages(prev => prev.filter(p => p.id !== id))
  }

  function rotatePage(id: string) {
    const page = pages.find(p => p.id === id)
    if (!page) return
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalHeight
      canvas.height = img.naturalWidth
      const ctx = canvas.getContext('2d')!
      ctx.translate(canvas.width, 0)
      ctx.rotate(Math.PI / 2)
      ctx.drawImage(img, 0, 0)
      const dataUrl = canvas.toDataURL('image/jpeg', 0.92)
      setPages(prev => prev.map(p => p.id === id ? { ...p, imageData: dataUrl } : p))
    }
    img.src = page.imageData
  }

  function movePage(id: string, dir: -1 | 1) {
    setPages(prev => {
      const idx = prev.findIndex(p => p.id === id)
      const target = idx + dir
      if (idx < 0 || target < 0 || target >= prev.length) return prev
      const next = [...prev]
      const [moved] = next.splice(idx, 1)
      next.splice(target, 0, moved)
      return next
    })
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

  const quadPoints = detectedQuad
    ? `${detectedQuad.tl.x},${detectedQuad.tl.y} ${detectedQuad.tr.x},${detectedQuad.tr.y} ${detectedQuad.br.x},${detectedQuad.br.y} ${detectedQuad.bl.x},${detectedQuad.bl.y}`
    : ''

  return (
    <div className="toolWorkspace" style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFilePick}
        style={{ display: 'none' }}
      />

      <div style={{ flex: 1, padding: 20, overflowY: 'auto', background: 'var(--bg-base)', display: 'flex', flexDirection: 'column' }}>

        {pages.length === 0 ? (
          <div className="scan-empty-state">
            <Camera size={48} opacity={0.3} style={{ marginBottom: 16 }} />
            <p style={{ margin: 0, fontSize: 16 }}>No pages scanned yet.</p>
            <p style={{ fontSize: 13, opacity: 0.7, marginBottom: 24 }}>Open the camera and let Slice auto-crop & enhance your scan.</p>
            <button className="primary" onClick={Capacitor.isNativePlatform() ? captureNativeFrame : openWebCamera} style={{ padding: '14px 24px', fontSize: 16 }}>
              <Camera size={20} /> Open Camera
            </button>
            {!Capacitor.isNativePlatform() && (
              <button className="secondary" onClick={() => fileInputRef.current?.click()} style={{ marginTop: 12 }}>
                <Upload size={18} /> Upload Photos
              </button>
            )}
          </div>
        ) : (
          <div className="scan-grid">
            {pages.map((page, i) => (
              <div key={page.id} className="scan-page-card">
                <div style={{ aspectRatio: '3/4', width: '100%' }}>
                  <img src={page.imageData} alt={`Page ${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
                <div className="scan-page-footer">Page {i + 1}</div>
                <div className="scan-page-tools">
                  <button onClick={() => movePage(page.id, -1)} disabled={i === 0} aria-label="Move page left"><ChevronLeft size={16} /></button>
                  <button onClick={() => rotatePage(page.id)} aria-label="Rotate page"><RotateCw size={16} /></button>
                  <button onClick={() => movePage(page.id, 1)} disabled={i === pages.length - 1} aria-label="Move page right"><ChevronRight size={16} /></button>
                  <button onClick={() => removePage(page.id)} aria-label="Delete page" className="scan-page-delete"><Trash2 size={16} /></button>
                </div>
              </div>
            ))}
          </div>
        )}

      </div>

      <div className="scan-actions-container">
        <button
          className="primary"
          onClick={Capacitor.isNativePlatform() ? captureNativeFrame : openWebCamera}
          style={{ width: '100%', padding: '16px', fontSize: 16, borderRadius: 'var(--radius-lg)' }}
          disabled={working}
        >
          <Camera size={20} />
          {pages.length === 0 ? 'Open Camera' : 'Add More Pages'}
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

      <AnimatePresence>
        {cameraOpen && (
          <motion.div
            className="scan-camera-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <div className="scan-camera-top">
              <button className="scan-camera-close" onClick={closeWebCamera} aria-label="Close camera">
                <X size={22} />
              </button>
            </div>

            <div className="scan-camera-feed" ref={feedRef}>
              {stream ? (
                <video ref={videoRef} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <div className="scan-camera-fallback">
                  <Camera size={40} opacity={0.8} />
                  <h3>{cameraError || 'Opening camera…'}</h3>
                  <p>{cameraError ? 'You can upload photos from your gallery instead.' : 'Allow camera access to continue.'}</p>
                  {cameraError && (
                    <button className="scan-camera-upload-inline" onClick={() => fileInputRef.current?.click()}>
                      <Upload size={18} /> Upload Photos
                    </button>
                  )}
                </div>
              )}

              <div className="scan-frame">
                <span className="scan-frame-corner tl" />
                <span className="scan-frame-corner tr" />
                <span className="scan-frame-corner bl" />
                <span className="scan-frame-corner br" />
              </div>

              {detectedQuad && (
                <svg className="scan-quad-overlay">
                  <polygon points={quadPoints} fill="rgba(111, 224, 168, 0.15)" stroke="#6FE0A8" strokeWidth="2" />
                </svg>
              )}

              <div className="scan-camera-flash" style={{ opacity: flash ? 0.8 : 0 }} />
            </div>

            <div className="scan-camera-filter">
              {FILTERS.map(f => (
                <button
                  key={f.id}
                  className={`scan-filter-btn ${filter === f.id ? 'active' : ''}`}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {pages.length > 0 && (
              <div className="scan-camera-thumbs">
                {pages.map((page, i) => (
                  <img key={page.id} src={page.imageData} alt={`Captured page ${i + 1}`} />
                ))}
              </div>
            )}

            <div className="scan-camera-bottom">
              <button className="scan-camera-done" onClick={closeWebCamera}>
                Done{` (${pages.length})`}
              </button>
              <button
                className="scan-camera-capture"
                onClick={captureFromVideo}
                disabled={!stream}
                aria-label="Capture photo"
              >
                <Camera size={24} />
              </button>
              <button
                className="scan-camera-upload"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Upload from gallery"
              >
                <Upload size={20} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
