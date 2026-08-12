import { FileText, X } from 'lucide-react'
import { toast } from 'sonner'
import { usePdfStore } from '../store'
import { forgetPreview } from '../PagePreview'
import { Upload } from './Upload'
import type { PdfFile } from '../types'
import { motion, AnimatePresence } from 'framer-motion'

const formatBytes = (bytes: number) => bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

export function Queue({ files, activeId }: { files: PdfFile[]; activeId: string | null }) {
  const { active, remove } = usePdfStore()
  
  const removeFile = (file: PdfFile) => { 
    forgetPreview(file.file); 
    remove(file.id); 
    toast.message(`${file.name} removed`) 
  }

  return (
    <aside className="queue">
      <div className="panelHeading">
        <span>YOUR FILES</span>
        <span>{files.length}</span>
      </div>
      <div className="fileList">
        <AnimatePresence initial={false}>
          {files.map((file) => (
            <motion.div 
              layout 
              initial={{ opacity: 0, scale: 0.95 }} 
              animate={{ opacity: 1, scale: 1 }} 
              exit={{ opacity: 0, scale: 0.95, height: 0, marginBottom: 0 }} 
              transition={{ duration: 0.2 }}
              key={file.id} 
              className={`fileItem ${activeId === file.id ? 'selected' : ''}`}
            >
              <button className="fileSelect" onClick={() => active(file.id)} aria-label={`Select ${file.name}`}>
                <FileText />
                <span>
                  <b>{file.name}</b>
                  <small>{file.pages} pages · {formatBytes(file.size)}</small>
                </span>
                <i className={file.status} />
              </button>
              <button className="removeFile" aria-label={`Remove ${file.name}`} title={`Remove ${file.name}`} onClick={(e) => { e.stopPropagation(); removeFile(file) }}>
                <X />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <Upload compact />
    </aside>
  )
}
