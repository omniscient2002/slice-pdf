import { useState, useRef, useEffect } from 'react'
import { Camera, LoaderCircle, X, Settings2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { PDFDocument } from 'pdf-lib'
import { applyFilterToImage, FilterType } from '../../services/pdfScan'
import { usePdfStore } from '../../store'
import type { ScannedPage } from '../../types'
import { readPdf } from '../../services/fileHelpers'

export function ScanCombineModal({ onClose }: { onClose: () => void }) {
  const { files, activeId, updateFile } = usePdfStore()
  const current = files.find(f => f.id === activeId)
  
  const [working, setWorking] = useState(false)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [pages, setPages] = useState<ScannedPage[]>([])
  const [activeFilter, setActiveFilter] = useState<FilterType>('none')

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
    initCamera()
    return () => {
      if (stream) stream.getTracks().forEach(t => t.stop())
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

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

  async function processAndCombine() {
    if (!current) return toast.error('No active PDF selected.')
    if (pages.length === 0) return toast.error('Capture at least one page.')
    setWorking(true)
    try {
      // 1. Create a new PDF with the scanned pages
      const scannedPdf = await PDFDocument.create()
      for (const page of pages) {
        const imgBytes = await fetch(page.imageData).then(res => res.arrayBuffer())
        const image = await scannedPdf.embedJpg(imgBytes)
        const pdfPage = scannedPdf.addPage([image.width, image.height])
        pdfPage.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
      }
      
      // 2. Load the active PDF
      const currentBytes = await current.file.arrayBuffer()
      const mainPdf = await PDFDocument.load(currentBytes)
      
      // 3. Merge them
      const copiedPages = await mainPdf.copyPages(scannedPdf, scannedPdf.getPageIndices())
      copiedPages.forEach(p => mainPdf.addPage(p))
      
      // 4. Save and update store
      const mergedBytes = await mainPdf.save()
      const mergedBlob = new Blob([mergedBytes as any], { type: 'application/pdf' })
      const mergedFile = new File([mergedBlob], current.name, { type: 'application/pdf' })
      
      // update file in store
      const newPdfFile = { 
        ...current, 
        file: mergedFile, 
        size: mergedFile.size,
        pages: await readPdf(mergedFile)
      }
      
      updateFile(current.id, newPdfFile)
      
      toast.success('Scanned pages combined with the current PDF!')
      onClose()
    } catch (e) {
      console.error(e)
      toast.error('Failed to combine scanned pages.')
    } finally {
      setWorking(false)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: 'var(--bg-surface)', width: '90vw', maxWidth: 900, height: '80vh', borderRadius: 'var(--radius)', display: 'flex', flexDirection: 'column', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)' }}>
        
        <div style={{ padding: '16px 24px', borderBottom: '1px solid rgba(255,255,255,0.1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-base)' }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Scan & Combine</h2>
          <button onClick={onClose} style={{ background: 'transparent', padding: 4, cursor: 'pointer' }}><X /></button>
        </div>

        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 300px', overflow: 'hidden' }}>
          <div style={{ background: 'var(--black, #000)', position: 'relative', display: 'flex' }}>
            {stream ? (
              <video 
                ref={videoRef} 
                autoPlay 
                playsInline 
                style={{ 
                  width: '100%', height: '100%', objectFit: 'contain',
                  filter: activeFilter === 'bw' || activeFilter === 'grayscale' ? 'grayscale(100%)' : (activeFilter === 'contrast' ? 'contrast(150%)' : 'none') 
                }}
              />
            ) : (
              <div style={{ margin: 'auto', color: 'var(--text-muted)' }}>Requesting camera access...</div>
            )}
            <div style={{ position: 'absolute', bottom: 30, left: 0, right: 0, display: 'flex', justifyContent: 'center' }}>
              <button 
                onClick={captureFrame}
                style={{ 
                  width: 70, height: 70, borderRadius: '50%', background: 'var(--white)', 
                  border: '6px solid #6366f1', display: 'grid', placeItems: 'center',
                  boxShadow: 'none', cursor: 'pointer'
                }}
              >
                <Camera color="#6366f1" size={30} />
              </button>
            </div>
          </div>

          <div style={{ borderLeft: '1px solid rgba(255,255,255,0.1)', display: 'flex', flexDirection: 'column', background: 'var(--bg-base)' }}>
            <div style={{ padding: 20, borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
              <h3 style={{ margin: '0 0 16px 0', fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Settings2 size={16} /> Filter Settings
              </h3>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(['none', 'bw', 'grayscale', 'contrast'] as FilterType[]).map(f => (
                  <button 
                    key={f}
                    onClick={() => setActiveFilter(f)}
                    style={{
                      padding: '6px 12px', fontSize: 12, borderRadius: 'var(--radius)', cursor: 'pointer',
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
                      style={{ position: 'absolute', top: 4, right: 4, background: 'var(--danger)', padding: 4, borderRadius: 'var(--radius)', cursor: 'pointer', color: 'white', border: 'none' }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            
            <div style={{ padding: 20, borderTop: '1px solid rgba(255,255,255,0.1)' }}>
               <button className="primary" style={{ width: '100%' }} onClick={processAndCombine} disabled={working || pages.length === 0 || !current}>
                 {working ? <LoaderCircle className="spin" /> : 'Merge to Active PDF'}
               </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
