import { useState } from 'react'
import { usePdfStore } from '../store'
import { ToolId } from '../types'
import { pathForTool } from '../seo/routes'
import { 
  Scissors, Files, ArrowLeftRight, FileType2, 
  ScanLine, Edit3, Shield, PenTool, 
  Stamp, Minimize2, Crop, Wrench, Package, Settings, ShieldCheck, Library, Workflow, Search
} from 'lucide-react'
import { motion, Variants } from 'framer-motion'

interface ToolTileProps {
  title: string
  description: string
  icon: React.ReactNode
  toolId: ToolId
  className: string
  /** Adds a "New" marker so recently added tools are noticeable. */
  isNew?: boolean
  /** Extra words the filter should match (keywords are not shown). */
  search?: string
  /** Live filter text; a tile that does not match renders nothing. */
  query?: string
}

const listContainer: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.04, delayChildren: 0.08 } }
}

const tileItem: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 24 } }
}

function ToolTile({ title, description, icon, toolId, className, isNew, search, query }: ToolTileProps) {
  const setTool = usePdfStore((s) => s.setTool)
  const href = pathForTool(toolId)

  // Filter in React: a CSS attribute selector cannot compare a parent's value
  // against a child's, so matching has to happen here.
  const q = (query ?? '').trim().toLowerCase()
  if (q && !`${title} ${description} ${search ?? ''}`.toLowerCase().includes(q)) return null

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
      <div className="tool-tile-head">
        <h3>{title}</h3>
        {isNew && <span className="tool-tile-new">New</span>}
      </div>
      <p>{description}</p>
    </motion.a>
  )
}

export function ToolSelector() {
  const [query, setQuery] = useState('')

  return (
    <div className="dashboard-container">
      <motion.div 
        className="dashboard-header"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      >
        <p className="dashboard-title">PDF tools,{'\n'}beautifully simple.</p>
        <p>
          Private, fast, and entirely in your browser. Your files never leave this device.
        </p>
      </motion.div>
      
      <div className="tool-filter">
        <Search size={17} aria-hidden="true" />
        <input
          className="tool-filter-input"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search tools — try &#39;watermark&#39;, &#39;word&#39;, &#39;safe&#39;…"
          aria-label="Search PDF tools"
        />
      </div>

      <motion.div 
        variants={listContainer} 
        initial="hidden" 
        animate="show"
        className="tool-gallery"
      >
        <ToolTile
          title="Flows"
          description="Chain several tools into one job."
          icon={<Workflow size={20} strokeWidth={2.5} />}
          toolId="flows"
          className="flows"
          isNew
          query={query}
          search="workflow pipeline batch chain steps sequence combine"
        />

        <ToolTile 
          title="Merge" 
          description="Combine multiple PDFs into one."
          icon={<Files size={20} strokeWidth={2.5} />}
          toolId="merge"
          className="merge"
    query={query}
          />

        <ToolTile 
          title="Split" 
          description="Extract pages or cut at specific points."
          icon={<Scissors size={20} strokeWidth={2.5} />}
          toolId="split"
          className="split"
    query={query}
          />
        
        <ToolTile 
          title="Compress" 
          description="Reduce file size while keeping quality."
          icon={<Minimize2 size={20} strokeWidth={2.5} />}
          toolId="compress"
          className="compress"
    query={query}
          />
        
        <ToolTile 
          title="Convert" 
          description="PDF to Word, Excel, images, and more."
          icon={<FileType2 size={20} strokeWidth={2.5} />}
          toolId="convert"
          className="convert"
    query={query}
          />

        <ToolTile 
          title="Edit" 
          description="Add text, shapes, and annotations."
          icon={<Edit3 size={20} strokeWidth={2.5} />}
          toolId="edit"
          className="edit"
    query={query}
          />

        <ToolTile 
          title="Organize" 
          description="Reorder, rotate, or remove pages."
          icon={<ArrowLeftRight size={20} strokeWidth={2.5} />}
          toolId="organize"
          className="organize"
    query={query}
          />

        <ToolTile 
          title="Sign & Forms" 
          description="Draw signatures and flatten form fields."
          icon={<PenTool size={20} strokeWidth={2.5} />}
          toolId="forms"
          className="forms"
    query={query}
          />

        <ToolTile 
          title="Crop" 
          description="Trim margins and resize pages."
          icon={<Crop size={20} strokeWidth={2.5} />}
          toolId="crop"
          className="crop"
    query={query}
          />

        <ToolTile 
          title="Stamps" 
          description="Add page numbers, watermarks, and labels."
          icon={<Stamp size={20} strokeWidth={2.5} />}
          toolId="stamps"
          className="stamps"
    query={query}
          />

        <ToolTile 
          title="Protect" 
          description="Encrypt or unlock password-protected PDFs."
          icon={<Shield size={20} strokeWidth={2.5} />}
          toolId="security"
          className="security"
    query={query}
          />

        <ToolTile 
          title="Scan & OCR" 
          description="Capture paper and make it searchable."
          icon={<ScanLine size={20} strokeWidth={2.5} />}
          toolId="scan"
          className="scan"
    query={query}
          />

        <ToolTile 
          title="Repair" 
          description="Fix corrupted PDFs and clean metadata."
          icon={<Wrench size={20} strokeWidth={2.5} />}
          toolId="repair"
          className="repair"
    query={query}
          />

        <ToolTile 
          title="Metadata" 
          description="View and edit PDF properties."
          icon={<Settings size={20} strokeWidth={2.5} />}
          toolId="meta"
          className="meta"
    query={query}
          />

        <ToolTile
          title="Your Vault"
          description="Search everything you have opened."
          icon={<Library size={20} strokeWidth={2.5} />}
          toolId="vault"
          className="vault"
          isNew
          search="search find history library archive open previous"
          query={query}
        />

        <ToolTile
          title="Safety Check"
          description="See what a PDF does before you open it."
          icon={<ShieldCheck size={20} strokeWidth={2.5} />}
          toolId="safety"
          className="safety"
          isNew
          search="scan analyse analyze inspect malware javascript secure check is it safe"
          query={query}
        />

        <ToolTile 
          title="Batch Scan & Zip" 
          description="Scan multiple docs, auto-compress, and ZIP."
          icon={<Package size={20} strokeWidth={2.5} />}
          toolId="batchScan"
          className="batchScan"
    query={query}
          />
      </motion.div>
    </div>
  )
}
