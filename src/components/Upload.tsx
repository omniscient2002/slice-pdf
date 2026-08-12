import { useCallback, useState } from 'react'
import { useDropzone } from 'react-dropzone'
import { LoaderCircle, UploadCloud } from 'lucide-react'
import { toast } from 'sonner'
import { readPdf } from '../pdf'
import { usePdfStore } from '../store'
import type { PdfFile } from '../types'

export function Upload({ compact = false }: { compact?: boolean }) {
  const add = usePdfStore((s) => s.add)
  const [loading, setLoading] = useState(false)
  
  const onDrop = useCallback(async (accepted: File[], rejected: unknown[]) => {
    if (rejected.length) toast.error('Only PDF files can be added.')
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
  }, [add])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ accept: { 'application/pdf': ['.pdf'] }, onDrop, multiple: true })
  
  return (
    <button {...getRootProps()} className={`upload ${compact ? 'uploadCompact' : ''} ${isDragActive ? 'dragging' : ''}`}>
      <input {...getInputProps()} />
      {loading ? <LoaderCircle className="spin" /> : <UploadCloud />}
      <span>{loading ? 'Reading your PDFs…' : compact ? 'Add PDFs' : isDragActive ? 'Drop PDFs to add them' : 'Drop PDFs here'}</span>
      {!compact && <small>or click to browse · PDF files stay on this device</small>}
    </button>
  )
}
