import { useState, useRef, useEffect } from 'react'
import { Camera, ChevronRight, CheckCircle, Package, Plus, Trash2, X } from 'lucide-react'
import { buildTargetCompressedPdf, packagePdfsToZip } from '../../services/pdfBatchScan'
import { download } from '../../services/fileHelpers'
import { usePdfStore } from '../../store'

import type { StagedDoc } from '../../store'

function RenameRow({
  doc,
  onRename,
  onDelete,
  onEnterPress
}: {
  doc: StagedDoc,
  onRename: (val: string) => void,
  onDelete: () => void,
  onEnterPress: () => void
}) {
  const [localName, setLocalName] = useState(doc.finalName)
  const [isDeleting, setIsDeleting] = useState(false)

  // Prevent memory leaks and re-renders by memoizing the blob URL
  const previewUrl = useRef<string>('')
  useEffect(() => {
    if (doc.pdfBytes) {
      const exactBuffer = new ArrayBuffer(doc.pdfBytes.length)
      new Uint8Array(exactBuffer).set(doc.pdfBytes)
      previewUrl.current = URL.createObjectURL(new Blob([exactBuffer], { type: 'application/pdf' }))
    }
    return () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    }
  }, [doc.pdfBytes])

  return (
    <div
      className="stage-doc-card"
      style={{
        display: 'flex', gap: 16, background: 'var(--bg-surface)', padding: 16, borderRadius: 12, alignItems: 'center',
        opacity: isDeleting ? 0 : 1,
        transform: isDeleting ? 'scale(0.95) translateX(20px)' : 'scale(1) translateX(0)',
        transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
      }}
    >
      <button
        onClick={() => { if (previewUrl.current) window.open(previewUrl.current, '_blank') }}
        style={{ position: 'relative', width: 48, height: 60, borderRadius: 8, overflow: 'hidden', border: '2px solid var(--border-color)', padding: 0 }}
        title="Click to preview PDF"
      >
        {doc.imageUrls && doc.imageUrls.length > 0 ? (
          <img src={doc.imageUrls[0]} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <div style={{ width: '100%', height: '100%', background: '#fff' }} />
        )}
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,0.3)' }}>
          <span style={{ color: '#fff', fontSize: 10, fontWeight: 'bold' }}>PREVIEW</span>
        </div>
      </button>
      <div style={{ flex: 1 }}>
        <input
          className="rename-input"
          type="text"
          value={localName}
          onChange={e => setLocalName(e.target.value)}
          onBlur={() => onRename(localName)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              onRename(localName)
              onEnterPress()
            }
          }}
          style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-subtle)', padding: '8px 12px', borderRadius: 6, color: 'var(--text-primary)', fontSize: 16, outline: 'none', width: '100%', marginBottom: 8 }}
          placeholder="Document Name"
        />
        <div style={{ fontSize: 13, color: 'var(--color-accent)', fontWeight: 500 }}>
          {(doc.finalSize! / 1024).toFixed(1)} KB
        </div>
      </div>
      <button
        onClick={() => {
          setIsDeleting(true)
          setTimeout(onDelete, 300)
        }}
        style={{ color: 'var(--color-danger)', padding: 8, cursor: 'pointer' }}
      >
        <Trash2 size={20} />
      </button>
    </div>
  )
}

export function BatchScanCompressView() {
  const { setTool, batchScan, setBatchScanState, resetBatchScan } = usePdfStore()
  const { stage, currentPages, stagedDocs, compressProgress } = batchScan

  // Camera state
  const videoRef = useRef<HTMLVideoElement>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [flash, setFlash] = useState(false)

  // Start/Stop Camera
  useEffect(() => {
    if (stage === 'CAPTURE') {
      navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }
      }).then(s => setStream(s)).catch(err => console.error(err))
    }
    return () => {
      if (stream) stream.getTracks().forEach(t => t.stop())
    }
  }, [stage])

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream
    }
  }, [stream])

  const capturePage = () => {
    if (!videoRef.current) return
    const canvas = document.createElement('canvas')
    canvas.width = videoRef.current.videoWidth
    canvas.height = videoRef.current.videoHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(videoRef.current, 0, 0)

    setFlash(true)
    setTimeout(() => setFlash(false), 200)

    // Store as medium quality jpeg to save memory
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8)
    setBatchScanState({ currentPages: [...currentPages, dataUrl] })
  }

  const stageCurrentDocument = () => {
    if (currentPages.length === 0) return
    setBatchScanState({
      stagedDocs: [...stagedDocs, {
        id: Math.random().toString(36).substring(7),
        imageUrls: currentPages,
        finalName: `Document_${stagedDocs.length + 1}`,
        targetKb: 240
      }],
      currentPages: []
    })
  }

  const startCompression = async () => {
    setBatchScanState({ stage: 'COMPRESSING', compressProgress: 0 })

    const updatedDocs = [...stagedDocs]
    for (let i = 0; i < updatedDocs.length; i++) {
      const doc = updatedDocs[i]
      const pdfBytes = await buildTargetCompressedPdf(doc.imageUrls, doc.targetKb)
      doc.pdfBytes = pdfBytes
      doc.finalSize = pdfBytes.length
      setBatchScanState({ compressProgress: Math.round(((i + 1) / updatedDocs.length) * 100) })
    }

    // Free up object URLs / memory, but KEEP the first image as a thumbnail for Stage 3!
    updatedDocs.forEach(d => {
      d.imageUrls = d.imageUrls.length > 0 ? [d.imageUrls[0]] : []
    })

    setBatchScanState({ stagedDocs: updatedDocs, stage: 'RENAME_REVIEW' })
  }

  const downloadAll = async () => {
    const files = stagedDocs.map(d => ({
      name: d.finalName,
      bytes: d.pdfBytes!
    }))
    const zipBytes = await packagePdfsToZip(files)
    await download(`scanned_documents_${Date.now()}.zip`, zipBytes, 'application/zip')
    setBatchScanState({ stage: 'SUCCESS' })
  }

  if (stage === 'CAPTURE') {
    return (
      <div style={{ background: '#000', position: 'fixed', inset: 0, zIndex: 100, display: 'flex', flexDirection: 'column' }}>
        {/* Header */}
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: 16, zIndex: 10, display: 'flex', justifyContent: 'space-between' }}>
          <button onClick={() => setTool('dashboard')} style={{ background: 'rgba(0,0,0,0.5)', color: '#fff', border: 'none', width: 40, height: 40, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <X size={20} />
          </button>
          <div style={{ background: 'rgba(0,0,0,0.5)', color: '#fff', padding: '8px 16px', borderRadius: 20, display: 'flex', alignItems: 'center' }}>
            {stagedDocs.length} Docs Staged
          </div>
        </div>

        {/* Camera Feed */}
        <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
          {stream ? (
            <video
              ref={videoRef} autoPlay playsInline muted
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <div style={{ color: '#fff', textAlign: 'center', marginTop: '50vh' }}>Loading camera...</div>
          )}
          <div style={{
            position: 'absolute', inset: 0, background: '#fff',
            opacity: flash ? 0.8 : 0, transition: flash ? 'none' : 'opacity 0.4s', pointerEvents: 'none'
          }} />
        </div>

        {/* Bottom Controls */}
        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 10, padding: '24px 16px 48px 16px', background: 'rgba(0,0,0,0.6)', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Current Doc Pages */}
          {currentPages.length > 0 && (
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 8 }}>
              {currentPages.map((p, i) => (
                <img key={i} src={p} style={{ width: 40, height: 60, objectFit: 'cover', borderRadius: 4, border: '1px solid #333' }} />
              ))}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 16 }}>
            <button
              onClick={stageCurrentDocument}
              disabled={currentPages.length === 0}
              style={{
                background: currentPages.length > 0 ? 'var(--surface-orange)' : 'rgba(255,255,255,0.1)',
                color: currentPages.length > 0 ? 'var(--text-orange)' : 'rgba(255,255,255,0.5)',
                padding: '12px 16px', borderRadius: 12, fontWeight: 600,
                border: 'none', cursor: 'pointer', justifySelf: 'start',
                transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                opacity: currentPages.length === 0 ? 0.7 : 1,
                transform: 'scale(1)'
              }}
              onPointerDown={e => e.currentTarget.style.transform = 'scale(0.95)'}
              onPointerUp={e => e.currentTarget.style.transform = 'scale(1)'}
              onPointerLeave={e => e.currentTarget.style.transform = 'scale(1)'}
            >
              Stage ({currentPages.length})
            </button>

            <button
              onClick={capturePage}
              style={{
                width: 72, height: 72, borderRadius: '50%', background: 'rgba(255,255,255,0.2)',
                border: '3px solid #fff', display: 'grid', placeItems: 'center',
                padding: 0, cursor: 'pointer', justifySelf: 'center',
                transition: 'transform 0.1s cubic-bezier(0.16, 1, 0.3, 1)'
              }}
              onPointerDown={e => e.currentTarget.style.transform = 'scale(0.9)'}
              onPointerUp={e => e.currentTarget.style.transform = 'scale(1)'}
              onPointerLeave={e => e.currentTarget.style.transform = 'scale(1)'}
            >
              <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#fff', pointerEvents: 'none' }} />
            </button>

            <button
              onClick={() => setBatchScanState({ stage: 'COMPRESSING' })}
              disabled={stagedDocs.length === 0 && currentPages.length === 0}
              style={{
                background: 'var(--accent-primary, #fff)', color: '#000',
                padding: '12px 24px', borderRadius: 12, fontWeight: 600,
                border: 'none', cursor: 'pointer', justifySelf: 'end',
                transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                opacity: (stagedDocs.length === 0 && currentPages.length === 0) ? 0.5 : 1
              }}
              onPointerDown={e => e.currentTarget.style.transform = 'scale(0.95)'}
              onPointerUp={e => e.currentTarget.style.transform = 'scale(1)'}
              onPointerLeave={e => e.currentTarget.style.transform = 'scale(1)'}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (stage === 'COMPRESSING') {
    return (
      <div style={{ width: '100%', flex: 1, background: 'var(--bg-base)', overflowY: 'auto' }}>
        <div style={{ padding: '100px 5% 24px', maxWidth: 800, margin: '0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {compressProgress === 0 ? (
            <div style={{ width: '100%' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 8, flexWrap: 'wrap' }}>
                <button className="secondary" onClick={() => setBatchScanState({ stage: 'CAPTURE' })} style={{ padding: '8px 12px', fontSize: 13, width: 'auto' }}>
                  ← Camera
                </button>
                <h2 style={{ margin: 0, marginLeft: 'auto' }}>Target Compression</h2>
              </div>
              <p style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
                You have {stagedDocs.length} document{stagedDocs.length !== 1 ? 's' : ''} staged. Set the maximum file size you want for each.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 32 }}>
                {stagedDocs.map(doc => (
                  <div key={doc.id} className="stage-doc-card" style={{ display: 'flex', gap: 16, background: 'var(--bg-surface)', padding: 16, borderRadius: 12, alignItems: 'center' }}>
                    <img src={doc.imageUrls[0]} style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 8 }} />
                    <div style={{ flex: 1, color: 'var(--text-primary)' }}>{doc.finalName}</div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--bg-base)', padding: '8px 12px', borderRadius: 8 }}>
                      <input
                        className="no-spin"
                        type="number"
                        value={doc.targetKb}
                        onChange={e => {
                          const newKb = Number(e.target.value)
                          setBatchScanState({
                            stagedDocs: stagedDocs.map(d => d.id === doc.id ? { ...d, targetKb: newKb } : d)
                          })
                        }}
                        style={{ width: 60, background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: 16, outline: 'none', textAlign: 'right' }}
                      />
                      <span style={{ color: 'var(--text-muted)' }}>KB</span>
                    </div>
                  </div>
                ))}
              </div>

              <button className="primary" onClick={() => {
                if (currentPages.length > 0) stageCurrentDocument()
                setTimeout(startCompression, 100)
              }} style={{ width: '100%', padding: 16 }}>
                Start Compression
              </button>
            </div>
          ) : (
            <div style={{ textAlign: 'center' }}>
              <h2 style={{ marginBottom: 16 }}>Compressing...</h2>
              <div style={{ width: 300, height: 8, background: 'var(--bg-surface)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ width: `${compressProgress}%`, height: '100%', background: 'var(--color-accent)', transition: 'width 0.3s' }} />
              </div>
              <p style={{ marginTop: 16, color: 'var(--text-secondary)' }}>{compressProgress}%</p>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (stage === 'RENAME_REVIEW') {
    return (
      <div style={{ width: '100%', flex: 1, background: 'var(--bg-base)', overflowY: 'auto' }}>
        <div style={{ padding: '100px 5% 24px', maxWidth: 800, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24, flexWrap: 'wrap' }}>
            <button className="secondary" onClick={() => setBatchScanState({ compressProgress: 0, stage: 'COMPRESSING' })} style={{ padding: '8px 12px', fontSize: 13, width: 'auto' }}>
              ← Settings
            </button>
            <h2 style={{ margin: 0, marginLeft: 'auto' }}>Review & Rename</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {stagedDocs.map((doc, i) => (
              <RenameRow
                key={doc.id}
                doc={doc}
                onRename={(val) => setBatchScanState({ stagedDocs: stagedDocs.map(d => d.id === doc.id ? { ...d, finalName: val } : d) })}
                onDelete={() => setBatchScanState({ stagedDocs: stagedDocs.filter(d => d.id !== doc.id) })}
                onEnterPress={() => {
                  const inputs = document.querySelectorAll<HTMLInputElement>('.rename-input')
                  if (inputs[i + 1]) inputs[i + 1].focus()
                }}
              />
            ))}
          </div>

          <div style={{ marginTop: 32, display: 'flex', gap: 16, justifyContent: 'flex-end' }}>
            <button className="primary" onClick={downloadAll}>
              Package & Download ZIP
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ width: '100%', flex: 1, background: 'var(--bg-base)', overflowY: 'auto' }}>
      <div className="toolHero" style={{ paddingTop: 140 }}>
        <CheckCircle size={48} color="var(--color-accent)" style={{ marginBottom: 24 }} />
        <h2>All Done!</h2>
        <p>Your documents have been compressed and packaged.</p>
        <div style={{ marginTop: 32, display: 'flex', gap: 16, justifyContent: 'center' }}>
          <button className="primary" onClick={() => {
            resetBatchScan()
            setTool('dashboard')
          }}>Back to Home</button>
          <button className="secondary" onClick={() => {
            resetBatchScan()
          }}>Scan More</button>
        </div>
      </div>
    </div>
  )
}
