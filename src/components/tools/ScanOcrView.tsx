import { useState, useRef, useEffect } from 'react'
import { Camera, Download, LoaderCircle, Check, Settings2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { performOcr } from '../../services/pdfOcr'
import { applyFilterToImage, FilterType } from '../../services/pdfScan'
import { download } from '../../services/fileHelpers'
import { usePdfStore } from '../../store'
import type { ScannedPage } from '../../types'

export function ScanOcrView() {
  const { reset, setTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [progressMsg, setProgressMsg] = useState('')
  const [result, setResult] = useState<any>(null)
  
  const [stream, setStream] = useState<MediaStream | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [pages, setPages] = useState<ScannedPage[]>([])
  
  const [activeFilter, setActiveFilter] = useState<FilterType>('contrast')
  const [flash, setFlash] = useState(false)

  // Start camera when component mounts
  useEffect(() => {
    async function initCamera() {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ 
          video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } 
        })
        setStream(s)
      } catch (err) {
        toast.error('Could not access camera.')
      }
    }
    if (!result) {
      initCamera()
    }
    return () => {
      if (stream) stream.getTracks().forEach(t => t.stop())
    }
  }, [result]) // Only re-run if we leave result screen

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream
    }
  }, [stream])

  async function captureFrame() {
    if (!videoRef.current) return
    const canvas = document.createElement('canvas')
    canvas.width = videoRef.current.videoWidth
    canvas.height = videoRef.current.videoHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(videoRef.current, 0, 0)
    
    const rawDataUrl = canvas.toDataURL('image/jpeg', 0.9)
    const filteredUrl = await applyFilterToImage(rawDataUrl, activeFilter)
    
    setFlash(true)
    setTimeout(() => setFlash(false), 200)

    setPages(prev => [...prev, {
      id: crypto.randomUUID(),
      imageData: filteredUrl,
      filter: activeFilter
    }])
    toast.success('Page captured!')
  }

  function removePage(id: string) {
    setPages(prev => prev.filter(p => p.id !== id))
  }

  async function processDocument() {
    if (pages.length === 0) return toast.error('Capture at least one page.')
    setWorking(true)
    try {
      const output = await performOcr(pages, 'eng', (status, p) => {
        setProgressMsg(`${status} (${Math.round(p * 100)}%)`)
      })
      setResult(output)
    } catch (e) {
      console.error(e)
      toast.error(`Failed to generate PDF: ${e instanceof Error ? e.message : 'Unknown error'}`)
    } finally {
      setWorking(false)
    }
  }

  if (result) {
    return (
      <div className="toolEmptyState">
        <div className="toolHero">
          <div className="success-icon-container">
            <Check size={32} className="success-tick" />
          </div>
          <h2>Document Scanned!</h2>
          <p>Your searchable PDF is ready. Text has been extracted and overlaid.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32 }}>
            <button className="secondary" onClick={() => setResult(null)}>← Back to Editor</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { setResult(null); setPages([]) }}>Scan Another</button>
            <button className="primary" onClick={() => download(result.name, result.bytes, result.type)}>
              <Download size={18} style={{ marginRight: 8 }} /> Download Searchable PDF
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-sidebar">
        
        {/* Camera Viewport */}
        <div className="cameraViewport" style={{ background: 'var(--black, #000)', display: 'flex', flexDirection: 'column', position: 'relative' }}>
          <div style={{ flex: 1, position: 'relative', minHeight: '60vh' }}>
            {stream ? (
               <video 
                 ref={videoRef} 
                 autoPlay 
                 playsInline 
                 muted
                 style={{ 
                   position: 'absolute', inset: 0,
                   width: '100%', height: '100%', objectFit: 'contain',
                   filter: activeFilter === 'bw' || activeFilter === 'grayscale' ? 'grayscale(100%)' : (activeFilter === 'contrast' ? 'contrast(150%)' : 'none') 
                 }}
               />
            ) : (
              <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>Requesting camera access...</div>
            )}
            
            <div style={{ 
              position: 'absolute', inset: 0, background: '#ffffff', 
              opacity: flash ? 0.8 : 0, pointerEvents: 'none', 
              transition: flash ? 'none' : 'opacity 0.4s ease-out', zIndex: 50 
            }} />
          </div>
          
          <div style={{ position: 'sticky', bottom: 0, padding: '24px 0 32px 0', display: 'flex', justifyContent: 'center', gap: 20, zIndex: 100, background: 'linear-gradient(transparent, rgba(0,0,0,0.8) 30%)' }}>
            {/* Thumbnail Preview */}
            <div style={{ position: 'absolute', left: 24, bottom: 0, display: 'flex', alignItems: 'flex-end', height: '100%' }}>
              {pages.length > 0 && (
                <div style={{ 
                  width: 48, height: 64, borderRadius: 'var(--radius-sm)', overflow: 'hidden', 
                  border: '2px solid white', boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                  position: 'relative', background: 'var(--bg-elevated)',
                  animation: 'popIn 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)'
                }}>
                  <img src={pages[pages.length - 1].imageData} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="Latest scan" />
                  <div style={{ 
                    position: 'absolute', top: -6, right: -6, background: 'var(--accent-primary)', 
                    color: 'white', fontSize: 10, fontWeight: 'bold', borderRadius: '50%', 
                    width: 18, height: 18, display: 'grid', placeItems: 'center',
                    border: '2px solid white'
                  }}>
                    {pages.length}
                  </div>
                </div>
              )}
            </div>

            <button 
              onClick={captureFrame}
              aria-label="Capture page"
              style={{ 
                width: 72, height: 72, borderRadius: '50%', background: '#ffffff', 
                border: '6px solid var(--accent-primary)', display: 'grid', placeItems: 'center',
                boxShadow: '0 4px 12px rgba(0,0,0,0.3)', cursor: 'pointer',
                transition: 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)'
              }}
              onPointerDown={(e) => (e.currentTarget.style.transform = 'scale(0.95)')}
              onPointerUp={(e) => (e.currentTarget.style.transform = 'scale(1)')}
              onPointerLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
            >
              <Camera color="var(--accent-primary)" size={28} />
            </button>
          </div>
        </div>

        {/* Sidebar */}
        <div className="scanSidebar" style={{ background: 'var(--bg-surface)', borderLeft: '1px solid rgba(255,255,255,0.05)', display: 'flex', flexDirection: 'column' }}>
          
          <div style={{ padding: 20, borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
            <h3 style={{ margin: '0 0 16px 0', fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Settings2 size={16} /> Filter Settings
            </h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(['none', 'bw', 'grayscale', 'contrast'] as FilterType[]).map(f => (
                <button 
                  key={f}
                  onClick={() => setActiveFilter(f)}
                  style={{
                    padding: '6px 12px', fontSize: 12, borderRadius: 'var(--radius)',
                    background: activeFilter === f ? 'var(--accent-primary)' : 'var(--border-subtle)',
                    border: '1px solid rgba(255,255,255,0.1)'
                  }}
                >
                  {f.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div style={{ flex: 1, padding: 20, overflowY: 'auto' }}>
            <h3 style={{ margin: '0 0 16px 0', fontSize: 14 }}>Scanned Pages ({pages.length})</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {pages.map((page, i) => (
                <div key={page.id} style={{ position: 'relative', background: 'var(--bg-elevated)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
                  <img src={page.imageData} alt={`Page ${i+1}`} style={{ width: '100%', display: 'block' }} />
                  <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(0,0,0,0.6)', padding: '4px 8px', fontSize: 10 }}>
                    Page {i+1}
                  </div>
                  <button 
                    onClick={() => removePage(page.id)}
                    style={{ position: 'absolute', top: 4, right: 4, background: 'var(--danger)', padding: 4, borderRadius: 'var(--radius)' }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>

      <footer className="toolFooter" style={{ justifyContent: 'center' }}>
        <div className="footerActions" style={{ width: '100%', justifyContent: 'center' }}>
          <button className="primary" onClick={processDocument} disabled={working || pages.length === 0}>
            {working ? <LoaderCircle className="spin" /> : <Camera />}
            {working ? (progressMsg || 'Processing OCR...') : 'Generate Searchable PDF'}
          </button>
        </div>
      </footer>
    </div>
  )
}
