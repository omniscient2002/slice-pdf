import { useState, useRef, useEffect, useCallback } from 'react'
import { Camera, ChevronRight, CheckCircle, Package, Plus, Trash2, X, FileCheck, Upload as UploadIcon } from 'lucide-react'
import { toast } from 'sonner'
import { canvasToObjectUrl, imageUrlBytes, revokeImageUrls, toObjectUrl } from '../../services/pageImages'
import { buildTargetCompressedPdf, packagePdfsToZip } from '../../services/pdfBatchScan'
import { download, formatBytes, openFile } from '../../services/fileHelpers'
import { usePdfStore } from '../../store'

import type { StagedDoc } from '../../store'
import { Capacitor } from '@capacitor/core'
import { useDocumentScanner } from '../../hooks/useDocumentScanner'
import { getOp } from '../../services/operations'
import { enhanceScan, type ScanFilter } from '../../services/documentScan'
import { expandTemplate } from '../../services/naming'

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
  const thumb = doc.thumbUrl ?? doc.imageUrls[0]

  return (
    <div
      className="batch-rename-row"
      style={{
        opacity: isDeleting ? 0 : 1,
        transform: isDeleting ? 'scale(0.95) translateX(20px)' : 'scale(1) translateX(0)'
      }}
    >
      <button
        onClick={() => {
          if (doc.pdfBytes) {
            openFile(doc.finalName || `${doc.id}.pdf`, doc.pdfBytes, 'application/pdf')
          }
        }}
        className="batch-rename-preview"
        title="Click to preview PDF"
      >
        {thumb ? (
          <img src={thumb} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <div style={{ width: '100%', height: '100%', background: 'var(--bg-surface)' }} />
        )}
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,0.3)' }}>
          <span style={{ color: 'var(--text-primary)', fontSize: 'var(--font-xs)', fontWeight: 'bold' }}>PREVIEW</span>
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
          style={{ marginBottom: 'var(--space-2)' }}
          placeholder="Document Name"
        />
        {doc.error ? (
          <div style={{ fontSize: 13, color: 'var(--color-danger)', fontWeight: 500 }}>
            Failed — retry from Settings
          </div>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--color-accent)', fontWeight: 500 }}>
            {formatBytes(doc.finalSize ?? 0)}
            {doc.sourceSize && doc.finalSize && doc.sourceSize > doc.finalSize && (
              <span style={{ color: 'var(--color-success)', marginLeft: 8 }}>
                ↓ {Math.round((1 - doc.finalSize / doc.sourceSize) * 100)}% smaller
              </span>
            )}
          </div>
        )}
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
  const setTool = usePdfStore(s => s.setTool)
  const batchScan = usePdfStore(s => s.batchScan)
  const setBatchScanState = usePdfStore(s => s.setBatchScanState)
  const resetBatchScan = usePdfStore(s => s.resetBatchScan)
  const flowResume = usePdfStore(s => s.flowResume)
  const setFlowResume = usePdfStore(s => s.setFlowResume)
  const scanDefaults = usePdfStore(s => s.scanDefaults)
  const { stage, currentPages, stagedDocs, compressProgress } = batchScan

  // Only documents that produced real PDF bytes can be handed to the next step.
  const readyDocs = stagedDocs.filter((d) => d.pdfBytes && !d.error)

  // Camera state
  const videoRef = useRef<HTMLVideoElement>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [flash, setFlash] = useState(false)
  const [cameraActive, setCameraActive] = useState(true)
  const [cameraError, setCameraError] = useState<string | null>(null)

  const streamRef = useRef<MediaStream | null>(null)
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const { scan } = useDocumentScanner()
  // Cooperative cancellation between documents (the per-page loop can't be aborted).
  const cancelledRef = useRef(false)

  // Auto-open the native document scanner as soon as the capture screen appears.
  useEffect(() => {
    if (stage !== 'CAPTURE' || !Capacitor.isNativePlatform()) return
    if (currentPages.length > 0 || stagedDocs.length > 0) return
    capturePageNative()
  }, [stage])

  // Pause/resume camera when the app is backgrounded or the page is hidden (web only).
  useEffect(() => {
    if (Capacitor.isNativePlatform()) return

    const onVisibility = () => setCameraActive(!document.hidden)
    let removeAppState: (() => void) | undefined

    document.addEventListener('visibilitychange', onVisibility)
    import('@capacitor/app')
      .then(({ App }) => App.addListener('appStateChange', (s) => setCameraActive(s.isActive)))
      .then((listener) => {
        removeAppState = () => listener.remove()
      })
      .catch(() => {
        // ignore: web fallback already covers this
      })

    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      removeAppState?.()
    }
  }, [])

  // Start/Stop Camera (web only; native uses DocumentScanner)
  useEffect(() => {
    if (stage !== 'CAPTURE' || Capacitor.isNativePlatform() || !cameraActive) return

    const initCam = async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          // "ideal" (not "exact") lets laptops with only a front-facing webcam
          // fall back gracefully instead of failing with OverconstrainedError.
          video: { facingMode: { ideal: 'environment' } }
        })
        setStream(s)
        streamRef.current = s
        setCameraError(null)
      } catch (err: any) {
        console.error('Camera init error:', err)
        // Do NOT redirect away from the tool. Instead surface a clear message and
        // keep the image-upload fallback available so the operation still works.
        const message = err?.name === 'NotAllowedError'
          ? 'Camera permission was denied.'
          : 'No camera available on this device.'
        setCameraError(message)
        toast.error(`${message} You can upload scanned images instead.`)
      }
    }
    initCam()

    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop())
        streamRef.current = null
      }
    }
  }, [stage, cameraActive])

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream
    }
  }, [stream])

  const capturePageWeb = async () => {
    if (!videoRef.current) return
    const canvas = document.createElement('canvas')
    canvas.width = videoRef.current.videoWidth
    canvas.height = videoRef.current.videoHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(videoRef.current, 0, 0)

    setFlash(true)
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    flashTimerRef.current = setTimeout(() => setFlash(false), 200)

    // Medium-quality JPEG, and handed over as an object URL rather than a base64
    // string. See services/pageImages.ts: the encoded form costs a third more
    // again on top, and every page of a long scan is held at the same time.
    const url = await canvasToObjectUrl(canvas, 0.8)
    setBatchScanState({ currentPages: [...currentPages, url] })
  }

  const capturePageNative = async () => {
    try {
      const { images, cancelled } = await scan(24)
      if (cancelled) return
      if (images.length > 0) {
        const pages = await Promise.all(images.map(toObjectUrl))
        setBatchScanState({
          currentPages: [
            ...currentPages,
            ...pages
          ]
        })
        toast.success(`Scanned ${images.length} page(s)!`)
      }
    } catch (e: any) {
      console.error('Camera error:', e)
      toast.error('Could not open scanner. ' + (e?.message || 'Unknown error'))
    }
  }

  /**
   * Releases every page the scanner is holding.
   *
   * Called only on the paths that abandon the work — leaving the tool, starting
   * again. Staging a document is *not* one of them: the staged document keeps
   * pointing at the same URLs until its PDF has been written, so revoking there
   * would blank the review thumbnails.
   */
  const releaseAllPages = useCallback(() => {
    revokeImageUrls(currentPages)
    for (const doc of stagedDocs) revokeImageUrls(doc.imageUrls)
  }, [currentPages, stagedDocs])

  const capturePage = Capacitor.isNativePlatform() ? capturePageNative : capturePageWeb

  // Desktop / web fallback: import already-scanned images without a camera.
  // This keeps the Batch Scan operation usable on laptops and desktops where
  // getUserMedia is unavailable or the user prefers to upload existing scans.
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length === 0) return

    const accepted = files.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name))
    const rejected = files.length - accepted.length
    if (rejected > 0) toast.error(`${rejected} file(s) skipped — only images are supported.`)

    const pages: string[] = []
    for (const file of accepted) {
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onloadend = () => resolve(reader.result as string)
          reader.onerror = () => reject(new Error('read failed'))
          reader.readAsDataURL(file)
        })
        pages.push(await toObjectUrl(await downscaleImage(dataUrl, 2800)))
      } catch {
        toast.error(`Could not read "${file.name}".`)
      }
    }

    if (pages.length > 0) {
      setBatchScanState({ currentPages: [...currentPages, ...pages] })
      toast.success(`Added ${pages.length} page(s).`)
    }
  }

  /**
   * Resize a captured page, applying the scan filter the flow asked for.
   *
   * The filter is applied here rather than at compression time because it is a
   * property of the *capture* — greyscaling before resizing is what makes the
   * result small enough to hit the target, and applying it afterwards would
   * throw away the detail the resize had already thrown away.
   */
  const downscaleImage = (dataUrl: string, maxDim: number): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image()
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(img.width * scale))
        canvas.height = Math.max(1, Math.round(img.height * scale))
        const ctx = canvas.getContext('2d')
        if (!ctx) return resolve(dataUrl)
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        const filter = scanDefaults?.filter
        const filtered =
          filter && filter !== 'color'
            ? enhanceScan(canvas, filter as ScanFilter)
            : canvas
        try {
          resolve(filtered.toDataURL('image/jpeg', 0.85))
        } catch {
          resolve(dataUrl)
        }
      }
      img.onerror = () => resolve(dataUrl)
      img.src = dataUrl
    })
  }

  /** Name a staged document from the flow's rule, or the scanner's own. */
  const scanName = (index: number, pages: number): string => {
    const template = scanDefaults?.nameTemplate
    if (!template) return `Document_${index}`
    return expandTemplate(template, {
      name: 'Document',
      index,
      total: Math.max(1, stagedDocs.length + 1),
      pages,
      size: 0,
      origin: 'Document',
      depth: 0,
    }).trim() || `Document_${index}`
  }

  const stageCurrentDocument = () => {
    if (currentPages.length === 0) return
    const pageCount = currentPages.length
    setBatchScanState({
      stagedDocs: [...stagedDocs, {
        id: crypto.randomUUID(),
        imageUrls: currentPages,
        thumbUrl: currentPages[0],
        finalName: scanName(stagedDocs.length + 1, pageCount),
        // The flow's target when there is one, the scanner's own default
        // otherwise. A flow step that saved a size and then compressed to a
        // different one would be lying about what it did.
        targetKb: scanDefaults?.targetKb ?? 240
      }],
      currentPages: []
    })
    toast.success(
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <FileCheck size={22} color="var(--color-success, #22c55e)" />
        <div>
          <div style={{ fontWeight: 600 }}>Document staged</div>
          <div style={{ fontSize: 13, opacity: 0.8 }}>{pageCount} page{pageCount !== 1 ? 's' : ''} added</div>
        </div>
      </div>,
      { duration: 2500 }
    )
  }

  const startCompression = async () => {
    if (cancelledRef.current) return
    setBatchScanState({ stage: 'COMPRESSING', compressProgress: 0 })

    // Read the latest staged docs from the store so a document staged just
    // before this call (from captured pages) is not lost to a stale closure.
    const docs = usePdfStore.getState().batchScan.stagedDocs
    const updatedDocs = docs.map(d => ({ ...d, error: undefined }))

    let failed = 0
    for (let i = 0; i < updatedDocs.length; i++) {
      // Cancellation is checked between documents: buildTargetCompressedPdf
      // runs a fixed CPU loop that cannot be interrupted mid-page.
      if (cancelledRef.current) break
      const doc = updatedDocs[i]
      try {
        const pdfBytes = await buildTargetCompressedPdf(doc.imageUrls, doc.targetKb)
        doc.pdfBytes = pdfBytes
        doc.finalSize = pdfBytes.length
        const sizes = await Promise.all(doc.imageUrls.map(imageUrlBytes))
      doc.sourceSize = sizes.reduce((sum, n) => sum + n, 0)
      } catch (err: any) {
        // Isolate the failure: one bad document must not abandon the batch.
        doc.error = err?.message || 'Could not compress this document'
        failed++
      }
      setBatchScanState({ stagedDocs: [...updatedDocs] })
      setBatchScanState({ compressProgress: Math.round(((i + 1) / updatedDocs.length) * 100) })
    }

    const completed = updatedDocs.filter(d => d.pdfBytes && !d.error)
    if (cancelledRef.current) {
      // Keep whatever finished so far; the user can resume from Settings.
      setBatchScanState({ stagedDocs: updatedDocs, compressProgress: null })
      toast.info(`Stopped. ${completed.length} of ${updatedDocs.length} documents are ready.`)
      cancelledRef.current = false
      return
    }

    setBatchScanState({ stagedDocs: updatedDocs, compressProgress: null })

    if (completed.length === 0) {
      setBatchScanState({ stage: 'COMPRESSING' })
      toast.error('None of the documents could be compressed. Check the files and try again.')
      return
    }

    if (failed > 0) {
      toast.warning(
        `${completed.length} of ${updatedDocs.length} documents compressed. ` +
        `${failed} failed and can be retried from Settings.`
      )
    }
    setBatchScanState({ stage: 'RENAME_REVIEW' })
  }

  /**
   * Hand the captured documents to the rest of the flow.
   *
   * Only the documents that actually produced PDF bytes go across — a stack
   * that failed to compress has nothing to give the next step, and passing an
   * empty file along would fail a second time for no new reason.
   */
  const continueFlow = async () => {
    const resume = usePdfStore.getState().flowResume
    if (!resume) return
    const outputs = readyDocs.map((d) => ({
      id: `scan-${d.id}`,
      name: `${d.finalName}.pdf`,
      bytes: d.pdfBytes!,
      type: 'application/pdf',
    }))
    setFlowResume(null)
    setTool('flows')
    window.dispatchEvent(new CustomEvent('slicepdf:flow-resume', { detail: outputs }))
  }

  const downloadAll = async () => {
    try {
      // Only documents that actually produced a PDF are packaged.
      const files = stagedDocs
        .filter(d => d.pdfBytes && !d.error)
        .map(d => ({ name: d.finalName, bytes: d.pdfBytes! }))

      if (files.length === 0) {
        toast.error('There is nothing to package yet. Compress your documents first.')
        return
      }

      const zipBytes = await packagePdfsToZip(files)
      const saved = await download(`scanned_documents_${Date.now()}.zip`, zipBytes, 'application/zip')
      if (!saved) {
        toast.error('The ZIP could not be saved on this device. Try exporting individual PDFs.')
        return
      }
      setBatchScanState({ stage: 'SUCCESS' })
    } catch (err: any) {
      console.error('Download failed:', err)
      toast.error('Download failed: ' + (err.message || 'Unknown error'))
    }
  }

  if (stage === 'CAPTURE') {
    return (
      <div className="batch-camera-overlay">
        {/* Header */}
        <div className="batch-camera-header">
          <button onClick={() => setTool('dashboard')}>
            <X size={20} />
          </button>
          <div className="badge">
            {stagedDocs.length} Docs Staged
          </div>
        </div>

        {/* Camera Feed (web only) */}
        <div className="batch-camera-feed">
          {Capacitor.isNativePlatform() ? (
            <div className="batch-camera-instruction">
              <div className="batch-camera-instruction-card">
                <Camera size={40} style={{ margin: '0 auto 12px', opacity: 0.8 }} />
                <h3>Ready to scan</h3>
                <p>Tap <strong>Capture</strong> to scan pages.</p>
              </div>
            </div>
          ) : stream ? (
            <video
              ref={videoRef} autoPlay playsInline muted
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : cameraError ? (
            <div className="batch-camera-instruction">
              <div className="batch-camera-instruction-card">
                <Camera size={40} style={{ margin: '0 auto 12px', opacity: 0.6 }} />
                <h3>{cameraError}</h3>
                <p>Upload scanned images below to continue without a camera.</p>
              </div>
            </div>
          ) : (
            <div style={{ color: 'var(--text-primary)', textAlign: 'center', marginTop: '50vh' }}>Loading camera...</div>
          )}
          {!Capacitor.isNativePlatform() && (
            <div style={{
              position: 'absolute', inset: 0, background: '#fff',
              opacity: flash ? 0.8 : 0, transition: flash ? 'none' : 'opacity 0.4s', pointerEvents: 'none'
            }} />
          )}
        </div>

        {/* Bottom Controls */}
        <div className="batch-camera-footer">
          {/* Current Doc Pages */}
          {currentPages.length > 0 && (
            <div className="batch-camera-thumbs">
              {currentPages.map((p, i) => (
                <img key={i} src={p} alt={`Scanned page ${i + 1}`} />
              ))}
            </div>
          )}

          <div className="batch-camera-controls">
            <button
              onClick={stageCurrentDocument}
              disabled={currentPages.length === 0}
              className="batch-camera-btn-stage"
              style={{
                background: currentPages.length > 0 ? 'var(--surface-orange)' : 'rgba(255,255,255,0.22)',
                color: currentPages.length > 0 ? 'var(--text-orange)' : 'rgba(255,255,255,0.95)',
              }}
            >
              Stage ({currentPages.length})
            </button>

            <button
              onClick={capturePage}
              className="batch-camera-btn-capture"
              disabled={!Capacitor.isNativePlatform() && !!cameraError}
              style={!Capacitor.isNativePlatform() && cameraError ? { opacity: 0.5 } : undefined}
            >
              <Camera size={20} />
              <span>Capture</span>
            </button>

            <button
              onClick={() => {
                if (currentPages.length > 0) stageCurrentDocument()
                setBatchScanState({ stage: 'COMPRESSING' })
              }}
              disabled={stagedDocs.length === 0 && currentPages.length === 0}
              className="batch-camera-btn-done"
              style={{
                background: 'var(--color-accent)', color: 'var(--color-accent-text)',
                opacity: (stagedDocs.length === 0 && currentPages.length === 0) ? 0.85 : 1
              }}
            >
              Done
            </button>
          </div>

          {/* Image upload fallback for desktop / web without a camera */}
          {!Capacitor.isNativePlatform() && (
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleImageUpload}
                style={{ display: 'none' }}
              />
              <button
                onClick={() => imageInputRef.current?.click()}
                className="batch-camera-btn-upload"
                aria-label="Upload scanned images"
              >
                <UploadIcon size={18} />
                <span>Upload Images</span>
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (stage === 'COMPRESSING') {
    return (
      <div className="batch-compress-container">
        <div className="batch-compress-inner" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {compressProgress === null ? (
            <div style={{ width: '100%' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 8, flexWrap: 'wrap' }}>
                <button className="secondary" onClick={() => setBatchScanState({ stage: 'CAPTURE' })} style={{ padding: 'var(--space-2) var(--space-3)', fontSize: 'var(--font-sm)', width: 'auto' }}>
                  ← Camera
                </button>
                <h2 style={{ margin: 0, marginLeft: 'auto' }}>Target Compression</h2>
              </div>
              <p style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
                You have {stagedDocs.length} document{stagedDocs.length !== 1 ? 's' : ''} staged. Set the maximum file size you want for each.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 32 }}>
                {stagedDocs.map(doc => (
                  <div key={doc.id} className="stage-doc-card" style={{ display: 'flex', gap: 16, background: 'var(--bg-surface)', padding: 16, borderRadius: 'var(--radius-md)', alignItems: 'center', flexWrap: 'wrap', border: doc.error ? '1px solid var(--color-danger)' : undefined }}>
                    {doc.thumbUrl
                      ? <img src={doc.thumbUrl} alt="" style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 'var(--radius-sm)' }} />
                      : <div style={{ width: 40, height: 40, borderRadius: 'var(--radius-sm)', background: 'var(--bg-elevated)' }} />}
                    <div style={{ flex: 1, minWidth: 0, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {doc.finalName}
                      {doc.error && (
                        <div style={{ color: 'var(--color-danger)', fontSize: 'var(--font-xs)', marginTop: 2 }}>
                          {doc.error}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--bg-base)', padding: '8px 12px', borderRadius: 'var(--radius-sm)' }}>
                      <input
                        className="no-spin input"
                        type="number"
                        value={doc.targetKb}
                        onChange={e => {
                          const newKb = Number(e.target.value)
                          setBatchScanState({
                            stagedDocs: stagedDocs.map(d => d.id === doc.id ? { ...d, targetKb: newKb } : d)
                          })
                        }}
                        style={{ width: 80, textAlign: 'right' }}
                      />
                      <span style={{ color: 'var(--text-muted)' }}>KB</span>
                    </div>
                  </div>
                ))}
              </div>

              <button className="primary" onClick={() => {
                if (currentPages.length > 0) stageCurrentDocument()
                startCompression()
              }} style={{ width: '100%', padding: 16 }}>
                Start Compression
              </button>
            </div>
          ) : (
            <div style={{ textAlign: 'center' }}>
              <h2 style={{ marginBottom: 16 }}>Compressing...</h2>
              <div style={{ width: '100%', maxWidth: 300, height: 8, background: 'var(--bg-surface)', borderRadius: 'var(--radius-sm)', overflow: 'hidden' }}>
                <div style={{ width: `${compressProgress}%`, height: '100%', background: 'var(--color-accent)', transition: 'width 0.3s' }} />
              </div>
              <p style={{ marginTop: 16, color: 'var(--text-secondary)' }}>{compressProgress}%</p>
              <p style={{ marginTop: 4, color: 'var(--text-muted)', fontSize: 'var(--font-sm)' }}>
                Finished documents are kept if you stop.
              </p>
              <button
                className="secondary"
                onClick={() => { cancelledRef.current = true }}
                style={{ marginTop: 20, padding: '10px 18px', width: 'auto' }}
              >
                Stop after this document
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (stage === 'RENAME_REVIEW') {
    return (
      <div className="batch-compress-container">
        <div className="batch-compress-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24, flexWrap: 'wrap' }}>
            <button className="secondary" onClick={() => setBatchScanState({ compressProgress: null, stage: 'COMPRESSING' })} style={{ padding: '8px 12px', fontSize: 13, width: 'auto' }}>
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
                onDelete={() => {
                  // The only place a staged document's pages are genuinely
                  // dropped. Without this the object URLs for every deleted
                  // document stayed alive for the life of the tab.
                  revokeImageUrls(doc.imageUrls)
                  setBatchScanState({ stagedDocs: stagedDocs.filter(d => d.id !== doc.id) })
                }}
                onEnterPress={() => {
                  const inputs = document.querySelectorAll<HTMLInputElement>('.rename-input')
                  if (inputs[i + 1]) inputs[i + 1].focus()
                }}
              />
            ))}
          </div>

          <div style={{ marginTop: 32, display: 'flex', gap: 16, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <button className="primary" onClick={downloadAll}>
              Package & Download ZIP
            </button>
          </div>

          {/* Arrived here from a flow's Scan step. The flow still has steps to
              run, and it cannot know what they are unless they were left here
              when it handed off — so the choice is offered rather than assumed. */}
          {flowResume && readyDocs.length > 0 && (
            <div className="flowResume">
              <p>
                Your flow wanted to keep going:{' '}
                <strong>{flowResume.remaining.map((s) => getOp(s.op).label).join(' → ')}</strong>
                {' '}after the scan. Every staged document docks together.
              </p>
              <button className="primary" onClick={() => void continueFlow()}>
                Dock these {readyDocs.length} document{readyDocs.length === 1 ? '' : 's'} to the next stage
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div style={{ width: '100%', flex: 1, background: 'var(--bg-base)', overflowY: 'auto' }}>
      <div className="toolHero" style={{ paddingTop: 'clamp(24px, 12vh, 140px)' }}>
        <CheckCircle size={48} color="var(--color-accent)" style={{ marginBottom: 24 }} />
        <h2>All Done!</h2>
        <p>Your documents have been compressed and packaged.</p>
        <div style={{ marginTop: 32, display: 'flex', gap: 16, justifyContent: 'center' }}>
          <button className="primary" onClick={() => {
            releaseAllPages()
            resetBatchScan()
            setTool('dashboard')
          }}>Back to Home</button>
          <button className="secondary" onClick={() => {
            releaseAllPages()
            resetBatchScan()
          }}>Scan More</button>
        </div>
      </div>
    </div>
  )
}