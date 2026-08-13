import { useCallback, useState } from 'react'
import { useDropzone } from 'react-dropzone'
import { LoaderCircle, UploadCloud, Camera } from 'lucide-react'
import { toast } from 'sonner'
import { readPdf } from '../services/fileHelpers'
import { usePdfStore } from '../store'
import type { PdfFile } from '../types'

export function Upload({ compact = false }: { compact?: boolean }) {
  const add = usePdfStore((s) => s.add)
  const activeTool = usePdfStore((s) => s.activeTool)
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
    
    const accepted = droppedFiles.filter(isAccepted)
    const rejected = droppedFiles.filter(f => !isAccepted(f))
    
    if (rejected.length) toast.error(isConvert ? 'Unsupported file format.' : 'Only PDF files can be added.')
    if (!accepted.length) return
    setLoading(true)
    const items = await Promise.all(accepted.map(async (file): Promise<PdfFile | null> => {
      if (file.size > 50 * 1024 * 1024) toast.warning(`${file.name} is larger than 50 MB.`)
      try { 
        return { id: crypto.randomUUID(), file, name: file.name, pages: await readPdf(file), size: file.size, status: 'ready' } 
      } catch (err: unknown) { 
        if (err instanceof Error && (err.message.toLowerCase().includes('encrypted') || err.name === 'EncryptedPDFError')) {
          toast.error(`"${file.name}" is password protected. Please unlock it using the Security tool first.`)
        } else {
          toast.error(`Could not read ${file.name}. It may be damaged.`)
        }
        return null 
      }
    }))
    add(items.filter((item): item is PdfFile => item !== null))
    setLoading(false)
  }, [add, activeTool])

  const acceptString = activeTool === 'convert' 
    ? '.pdf,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/*' 
    : '.pdf,application/pdf'
    
  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop, multiple: true })
  
  const onCamera = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return
    setLoading(true)
    try {
      const file = e.target.files[0]
      const { PDFDocument } = await import('pdf-lib')
      
      const pdf = await PDFDocument.create()
      const arrayBuffer = await file.arrayBuffer()
      
      let image;
      if (file.type === 'image/jpeg' || file.type === 'image/jpg') {
        image = await pdf.embedJpg(arrayBuffer)
      } else {
        image = await pdf.embedPng(arrayBuffer)
      }
      
      const page = pdf.addPage([image.width, image.height])
      page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
      
      const pdfBytes = await pdf.save()
      const pdfFile = new File([pdfBytes as any], `Scan-${Date.now()}.pdf`, { type: 'application/pdf' })
      
      const item = { id: crypto.randomUUID(), file: pdfFile, name: pdfFile.name, pages: 1, size: pdfFile.size, status: 'ready' as const }
      add([item])
      toast.success('Scan added to queue!')
    } catch (err) {
      toast.error('Failed to process scan.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="upload-container">
      <button {...getRootProps()} className={`upload ${compact ? 'uploadCompact' : ''} ${isDragActive ? 'dragging' : ''}`} style={{ flex: 1 }}>
        <input {...getInputProps()} accept={acceptString} />
        {loading ? <LoaderCircle className="spin" strokeWidth={2.5} /> : <UploadCloud size={compact ? 20 : 32} strokeWidth={2.5} />}
        <span>{loading ? 'Reading files…' : compact ? 'Add files' : isDragActive ? 'Drop files to add them' : 'Drop files here'}</span>
        {!compact && <small>or click to browse · files stay on this device</small>}
      </button>
      <button className={`upload ${compact ? 'uploadCompact' : ''}`} onClick={() => document.getElementById('camera-upload')?.click()} style={{ width: 'auto', padding: compact ? '0 16px' : '0 24px', flexShrink: 0 }}>
        <input id="camera-upload" type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={onCamera} />
        <Camera size={compact ? 20 : 32} strokeWidth={2.5} />
        <span>Scan</span>
      </button>
    </div>
  )
}
