import { useActiveTool } from '../hooks/useRoute'
import { useCallback, useState } from 'react'
import { useDropzone } from 'react-dropzone'
import { LoaderCircle, UploadCloud, Clock, FileText, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { readPdfFromBytes, getMaxFileSize, formatBytes, isPdfBuffer, isEncryptedPdfError } from '../services/fileHelpers'
import { usePdfStore } from '../store'
import { mascot } from '../mascot'
import type { PdfFile } from '../types'

export function Upload({ compact = false }: { compact?: boolean }) {
  const add = usePdfStore((s) => s.add)
  const activeTool = useActiveTool()
  const recentFiles = usePdfStore((s) => s.recentFiles)
  const clearRecentFiles = usePdfStore((s) => s.clearRecentFiles)
  const [loading, setLoading] = useState(false)
  
  const onDrop = useCallback(async (droppedFiles: File[]) => {
    const isConvert = activeTool === 'convert'
    const isAccepted = (f: File) => {
      const name = f.name.toLowerCase()
      if (f.type === 'application/pdf' || name.endsWith('.pdf')) return true
      if (isConvert) {
        return name.endsWith('.doc') || name.endsWith('.docx') ||
               name.endsWith('.xls') || name.endsWith('.xlsx') ||
               name.endsWith('.ppt') || name.endsWith('.pptx') ||
               name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.png') ||
               f.type.startsWith('image/')
      }
      return false
    }
    
    const looksLikePdf = async (f: File) => {
      try {
        const buf = await f.arrayBuffer()
        return isPdfBuffer(buf)
      } catch {
        return false
      }
    }
    
    const accepted = droppedFiles.filter(isAccepted)
    const maybeCloudPdfs = droppedFiles.filter(f => !isAccepted(f) && (f.type === '' || f.type === 'application/octet-stream'))
    const cloudPdfs = (await Promise.all(maybeCloudPdfs.map(async f => (await looksLikePdf(f)) ? f : null))).filter(Boolean) as File[]
    accepted.push(...cloudPdfs)
    
    const rejected = droppedFiles.filter(f => !isAccepted(f) && !cloudPdfs.includes(f))
    
    if (rejected.length) {
      toast.error(isConvert ? 'Unsupported file format.' : 'Only PDF files can be added.')
      mascot.emit({ event: 'FILE_UPLOAD_FAILED', context: { reason: 'unsupported' } })
    }
    if (!accepted.length) return
    setLoading(true)
    try {
      const maxSize = getMaxFileSize()
      const items = await Promise.all(accepted.map(async (file): Promise<PdfFile | null> => {
        if (file.size > maxSize) {
          toast.error(`"${file.name}" is larger than the ${formatBytes(maxSize)} limit on this device.`)
          return null
        }
        try {
          const buffer = await file.arrayBuffer()
          
          let pagesCount = 1
          let encrypted = false
          const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf') || isPdfBuffer(buffer)
          
          if (isPdf) {
            try {
              pagesCount = await readPdfFromBytes(buffer)
            } catch (err) {
              if (isEncryptedPdfError(err)) {
                encrypted = true
                pagesCount = 0
              } else {
                throw err
              }
            }
          }

          if (encrypted) {
            toast.info(`"${file.name}" is password-protected. Unlock it in the Protect tool.`)
          }

          return { id: crypto.randomUUID(), file, name: file.name, pages: pagesCount, size: file.size, status: 'ready' as const, bytes: buffer, encrypted }
        } catch (err: unknown) {
          toast.error(`Could not read ${file.name}. It may be damaged.`)
          return null
        }
      }))
      const added = items.filter((item): item is PdfFile => item !== null)
      add(added)
      if (added.length > 0) {
        const pages = added.reduce((sum, f) => sum + (f.pages || 0), 0)
        mascot.emit({ event: 'FILE_UPLOADED', context: { count: added.length, pages, tool: activeTool } })
      } else {
        mascot.emit({ event: 'FILE_UPLOAD_FAILED', context: { reason: 'unreadable' } })
      }
    } finally {
      setLoading(false)
    }
  }, [add, activeTool])
  
  const handleRecentClick = async (recent: import('../store').RecentFile) => {
    if (!recent.bytes) {
      toast.info(`"${recent.name}" is no longer cached. Please add it again.`)
      return
    }
    setLoading(true)
    try {
      const type = recent.type || 'application/pdf'
      const file = new File([recent.bytes as unknown as BlobPart], recent.name, { type })
      let pagesCount = 1
      if (type === 'application/pdf' || recent.name.toLowerCase().endsWith('.pdf')) {
        pagesCount = await readPdfFromBytes(recent.bytes)
      }
      add([{ id: crypto.randomUUID(), file, name: file.name, pages: pagesCount, size: file.size, status: 'ready', bytes: recent.bytes }])
    } catch (e) {
      console.error(e)
      toast.error(`Could not load recent file ${recent.name}`)
    }
    setLoading(false)
  }

  const acceptConfig = activeTool === 'convert' 
    ? {
        'application/pdf': ['.pdf'],
        'image/*': ['.png', '.jpg', '.jpeg'],
        'application/msword': ['.doc'],
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
        'application/vnd.ms-excel': ['.xls'],
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
        'application/vnd.ms-powerpoint': ['.ppt'],
        'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx']
      }
    : {
        'application/pdf': ['.pdf']
      }
    
  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop, accept: acceptConfig as any, multiple: true })
  
  return (
    <div className="upload-container">
      <div className="upload-row">
        <button {...getRootProps({ role: 'button' })} className={`upload ${compact ? 'uploadCompact' : ''} ${isDragActive ? 'dragging' : ''}`} aria-busy={loading}>
          <input {...getInputProps()} />
          {loading ? <LoaderCircle className="spin" strokeWidth={2.5} /> : <UploadCloud size={compact ? 20 : 32} strokeWidth={2.5} />}
          <span>{loading ? 'Reading files…' : compact ? 'Add files' : isDragActive ? 'Drop files to add them' : 'Drop files here'}</span>
          {!compact && <small>or click to browse · up to {formatBytes(getMaxFileSize())} per file · files stay on this device</small>}
          <span role="status" aria-live="polite" aria-atomic="true" className="visually-hidden">
            {loading ? 'Reading files…' : ''}
          </span>
        </button>
      </div>
      
      {!compact && recentFiles.length > 0 && (
        <div style={{ marginTop: 'var(--space-6)', width: '100%', textAlign: 'left' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-3)' }}>
            <span className="eyebrow" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Clock size={14} /> RECENT FILES
            </span>
            <button
              onClick={clearRecentFiles}
              aria-label="Clear recent files"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 44,
                height: 44,
                padding: 0,
                background: 'transparent',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--color-danger)',
                cursor: 'pointer'
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {recentFiles.map(rf => (
              <button 
                key={rf.id} 
                onClick={() => handleRecentClick(rf)}
                className="secondary" 
                style={{ justifyContent: 'flex-start', padding: '12px', width: '100%', border: '1px solid var(--border-subtle)' }}
              >
                <FileText size={16} style={{ color: 'var(--color-accent)', marginRight: 8, flexShrink: 0 }} />
                <span className="clamp-1" style={{ flex: 1, textAlign: 'left' }}>{rf.name}</span>
                <span style={{ color: 'var(--text-secondary)', fontSize: '11px' }}>{(rf.size / 1024 / 1024).toFixed(2)} MB</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
