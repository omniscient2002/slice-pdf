import { usePdfStore } from '../store'
import { ToolId } from '../types'
import { pathForTool } from '../seo/routes'
import { 
  Scissors, Files, ArrowLeftRight, FileType2, 
  ScanLine, Edit3, Shield, PenTool, 
  Stamp, Minimize2, Crop, Wrench, Package, Settings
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
  show: { opacity: 1, transition: { staggerChildren: 0.04, delayChildren: 0.08 } }
}

const tileItem: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 24 } }
}

function ToolTile({ title, description, icon, toolId, className }: ToolTileProps) {
  const setTool = usePdfStore((s) => s.setTool)
  const href = pathForTool(toolId)

  return (
    <motion.a
      variants={tileItem}
      className={`tool-tile ${className}`}
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        setTool(toolId)
      }}
      aria-label={`${title}: ${description}`}
      data-tool-id={toolId}
    >
      <div className="tool-tile-icon">
        {icon}
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
    </motion.a>
  )
}

export function ToolSelector() {
  return (
    <div className="dashboard-container">
      <motion.div 
        className="dashboard-header"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      >
        <h1>PDF tools,{'\n'}beautifully simple.</h1>
        <p>
          Private, fast, and entirely in your browser. Your files never leave this device.
        </p>
      </motion.div>
      
      <motion.div 
        variants={listContainer} 
        initial="hidden" 
        animate="show"
        className="tool-gallery"
      >
        <ToolTile 
          title="Merge" 
          description="Combine multiple PDFs into one."
          icon={<Files size={20} strokeWidth={2.5} />}
          toolId="merge"
          className="merge"
        />

        <ToolTile 
          title="Split" 
          description="Extract pages or cut at specific points."
          icon={<Scissors size={20} strokeWidth={2.5} />}
          toolId="split"
          className="split"
        />
        
        <ToolTile 
          title="Compress" 
          description="Reduce file size while keeping quality."
          icon={<Minimize2 size={20} strokeWidth={2.5} />}
          toolId="compress"
          className="compress"
        />
        
        <ToolTile 
          title="Convert" 
          description="PDF to Word, Excel, images, and more."
          icon={<FileType2 size={20} strokeWidth={2.5} />}
          toolId="convert"
          className="convert"
        />

        <ToolTile 
          title="Edit" 
          description="Add text, shapes, and annotations."
          icon={<Edit3 size={20} strokeWidth={2.5} />}
          toolId="edit"
          className="edit"
        />

        <ToolTile 
          title="Organize" 
          description="Reorder, rotate, or remove pages."
          icon={<ArrowLeftRight size={20} strokeWidth={2.5} />}
          toolId="organize"
          className="organize"
        />

        <ToolTile 
          title="Sign & Forms" 
          description="Draw signatures and flatten form fields."
          icon={<PenTool size={20} strokeWidth={2.5} />}
          toolId="forms"
          className="forms"
        />

        <ToolTile 
          title="Crop" 
          description="Trim margins and resize pages."
          icon={<Crop size={20} strokeWidth={2.5} />}
          toolId="crop"
          className="crop"
        />

        <ToolTile 
          title="Stamps" 
          description="Add page numbers, watermarks, and labels."
          icon={<Stamp size={20} strokeWidth={2.5} />}
          toolId="stamps"
          className="stamps"
        />

        <ToolTile 
          title="Protect" 
          description="Encrypt or unlock password-protected PDFs."
          icon={<Shield size={20} strokeWidth={2.5} />}
          toolId="security"
          className="security"
        />

        <ToolTile 
          title="Scan & OCR" 
          description="Capture paper and make it searchable."
          icon={<ScanLine size={20} strokeWidth={2.5} />}
          toolId="scan"
          className="scan"
        />

        <ToolTile 
          title="Repair" 
          description="Fix corrupted PDFs and clean metadata."
          icon={<Wrench size={20} strokeWidth={2.5} />}
          toolId="repair"
          className="repair"
        />

        <ToolTile 
          title="Metadata" 
          description="View and edit PDF properties."
          icon={<Settings size={20} strokeWidth={2.5} />}
          toolId="meta"
          className="meta"
        />

        <ToolTile 
          title="Batch Scan & Zip" 
          description="Scan multiple docs, auto-compress, and ZIP."
          icon={<Package size={20} strokeWidth={2.5} />}
          toolId="batchScan"
          className="batchScan"
        />
      </motion.div>
    </div>
  )
}
