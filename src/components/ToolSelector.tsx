import { usePdfStore } from '../store'
import { ToolId } from '../types'
import { 
  Scissors, Files, ArrowLeftRight, FileType2, 
  ScanLine, Edit3, Shield, PenTool, 
  Stamp, Minimize2, Crop, Wrench 
} from 'lucide-react'
import { motion, Variants } from 'framer-motion'

interface ToolTileProps {
  title: string
  description: string
  icon: React.ReactNode
  toolId: ToolId
  className: string
}

const listContainer: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.1 } }
}

const tileItem: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 260, damping: 20 } }
}

function ToolTile({ title, description, icon, toolId, className }: ToolTileProps) {
  const setTool = usePdfStore((s) => s.setTool)
  
  return (
    <motion.div 
      variants={tileItem}
      className={`tool-tile ${className}`}
      onClick={() => setTool(toolId)}
    >
      <div className="tool-tile-icon">
        {icon}
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
    </motion.div>
  )
}

export function ToolSelector() {
  return (
    <div className="dashboard-container">
      <motion.div 
        className="dashboard-header"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      >
        <h1>PDF tools, beautifully simple.</h1>
        <p>
          Your personal digital paper atelier. Select a tool below to begin.
        </p>
      </motion.div>
      
      <motion.div 
        variants={listContainer} 
        initial="hidden" 
        animate="show"
        className="tool-gallery"
      >
        <ToolTile 
          title="Split PDF" 
          description="Extract individual pages or cut documents precisely."
          icon={<Scissors size={24} strokeWidth={2.5} />}
          toolId="split"
          className="split"
        />
        
        <ToolTile 
          title="Merge Documents" 
          description="Combine multiple files seamlessly."
          icon={<Files size={24} strokeWidth={2.5} />}
          toolId="merge"
          className="merge"
        />
        
        <ToolTile 
          title="Organize" 
          description="Reorder or remove pages."
          icon={<ArrowLeftRight size={24} strokeWidth={2.5} />}
          toolId="organize"
          className="organize"
        />

        <ToolTile 
          title="Compress" 
          description="Reduce file size quickly."
          icon={<Minimize2 size={24} strokeWidth={2.5} />}
          toolId="compress"
          className="compress"
        />
        
        <ToolTile 
          title="Convert" 
          description="Transform to or from PDF formats."
          icon={<FileType2 size={24} strokeWidth={2.5} />}
          toolId="convert"
          className="convert"
        />

        <ToolTile 
          title="Stamps & Marks" 
          description="Add page numbers and labels."
          icon={<Stamp size={24} strokeWidth={2.5} />}
          toolId="stamps"
          className="stamps"
        />

        <ToolTile 
          title="Edit Document" 
          description="Add text, shapes, and ink annotations."
          icon={<Edit3 size={24} strokeWidth={2.5} />}
          toolId="edit"
          className="edit"
        />

        <ToolTile 
          title="Sign & Forms" 
          description="Sign documents and create fillable fields."
          icon={<PenTool size={24} strokeWidth={2.5} />}
          toolId="forms"
          className="forms"
        />

        <ToolTile 
          title="Scan & OCR" 
          description="Capture paper and extract text."
          icon={<ScanLine size={24} strokeWidth={2.5} />}
          toolId="scan"
          className="scan"
        />

        <ToolTile 
          title="Repair" 
          description="Fix corrupted documents and metadata."
          icon={<Wrench size={24} strokeWidth={2.5} />}
          toolId="repair"
          className="repair"
        />

        <ToolTile 
          title="Protect" 
          description="Encrypt files and redact text."
          icon={<Shield size={24} strokeWidth={2.5} />}
          toolId="security"
          className="security"
        />

        <ToolTile 
          title="Crop Canvas" 
          description="Trim margins and adjust document layout."
          icon={<Crop size={24} strokeWidth={2.5} />}
          toolId="crop"
          className="crop"
        />
      </motion.div>
    </div>
  )
}
