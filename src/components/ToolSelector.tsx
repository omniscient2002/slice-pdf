import { usePdfStore } from '../store'
import { ToolId } from '../types'
import { 
  Scissors, Files, ArrowLeftRight, FileType2, 
  ScanLine, Edit3, Shield, PenTool, 
  Stamp, Minimize2, Crop, Wrench 
} from 'lucide-react'
import { motion, Variants } from 'framer-motion'

interface CategoryCardProps {
  title: string
  description: string
  icon: React.ReactNode
  tools: { id: ToolId; name: string }[]
  color: string
}

const cardItem: Variants = {
  hidden: { opacity: 0, y: 40, scale: 0.95, filter: 'blur(10px)' },
  show: { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', transition: { type: 'spring', stiffness: 300, damping: 24 } }
}

const toolItem: Variants = {
  hidden: { opacity: 0, x: -10 },
  show: { opacity: 1, x: 0, transition: { type: 'spring', stiffness: 300, damping: 24 } }
}

function CategoryCard({ title, description, icon, tools, color }: CategoryCardProps) {
  const setTool = usePdfStore((s) => s.setTool)
  
  return (
    <motion.div 
      variants={cardItem}
      className="categoryCard" 
      style={{ '--accent': color, cursor: 'pointer' } as any}
      onClick={() => setTool(tools[0].id)}
    >
      <div className="categoryHeader">
        <div className="categoryIcon" style={{ background: `color-mix(in srgb, ${color} 20%, transparent)` }}>
          {icon}
        </div>
        <div>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
      </div>
      <motion.div className="toolGrid" variants={{ show: { transition: { staggerChildren: 0.1 } } }}>
        {tools.map(tool => (
          <motion.button key={tool.id} variants={toolItem} className="toolButton" onClick={() => setTool(tool.id)}>
            {tool.name}
          </motion.button>
        ))}
      </motion.div>
    </motion.div>
  )
}

export function ToolSelector() {
  const horizontalSweepContainer: Variants = {
    hidden: { opacity: 1 },
    show: { opacity: 1, transition: { staggerChildren: 0.1, delayChildren: 0.1 } }
  }
  const horizontalSweepItem: Variants = {
    hidden: { x: '-100vw', opacity: 0, filter: 'blur(20px) skewX(20deg)' },
    show: { x: '0vw', opacity: 1, filter: 'blur(0px) skewX(0deg)', transition: { type: 'spring', stiffness: 60, damping: 14, mass: 1 } }
  }
  const gridContainer: Variants = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.4 } }
  }

  return (
    <motion.div className="toolSelector" initial="hidden" animate="show">
      <motion.div className="hero" variants={horizontalSweepContainer}>
        <motion.span className="eyebrow" variants={horizontalSweepItem} style={{ display: 'inline-block' }}>SLICE. · PRIVATE · OFFLINE · FAST</motion.span>
        
        <h1 style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ display: 'flex', overflow: 'hidden' }}>
            {"Welcome to Slice.".split(' ').map((word, i) => (
              <motion.span key={i} variants={horizontalSweepItem} style={{ display: 'inline-block', marginRight: '0.25em' }}>
                {word}
              </motion.span>
            ))}
          </div>
          <div style={{ display: 'flex', overflow: 'hidden' }}>
            {"Your PDF Studio.".split(' ').map((word, i) => (
              <motion.em key={i} variants={horizontalSweepItem} style={{ display: 'inline-block', marginRight: '0.25em' }}>
                {word}
              </motion.em>
            ))}
          </div>
        </h1>
        
        <motion.p variants={horizontalSweepItem}>54 tools. Zero uploads. Processing happens locally in your browser.</motion.p>
      </motion.div>
      
      <motion.div className="dashboardGrid" variants={gridContainer} initial="hidden" animate="show">
        <CategoryCard 
          title="Split" 
          description="Separate one page or a whole set for easy conversion into independent PDF files."
          color="#f43f5e"
          icon={<Scissors color="#f43f5e" />}
          tools={[
            { id: 'split', name: 'Split PDF' }
          ]}
        />
        
        <CategoryCard 
          title="Merge PDFs" 
          description="Combine PDFs in the order you want with the easiest PDF merger available."
          color="#8b5cf6"
          icon={<Files color="#8b5cf6" />}
          tools={[
            { id: 'merge', name: 'Merge PDF' }
          ]}
        />
        
        <CategoryCard 
          title="Organize PDF" 
          description="Sort, add and delete PDF pages. Drag and drop the page thumbnails to reorder."
          color="#3b82f6"
          icon={<ArrowLeftRight color="#3b82f6" />}
          tools={[
            { id: 'organize', name: 'Organize Pages' }
          ]}
        />
        
        <CategoryCard 
          title="Convert to PDF" 
          description="Convert Word, Excel, PowerPoint and images to PDF or vice versa."
          color="#10b981"
          icon={<FileType2 color="#10b981" />}
          tools={[
            { id: 'convert', name: 'Convert Formats' }
          ]}
        />

        <CategoryCard 
          title="Scan & OCR" 
          description="Scan documents with your camera and extract text with Optical Character Recognition."
          color="#f59e0b"
          icon={<ScanLine color="#f59e0b" />}
          tools={[
            { id: 'scan', name: 'Camera Scanner' }
          ]}
        />

        <CategoryCard 
          title="Edit & Annotate" 
          description="Add text, images, shapes or freehand annotations to a PDF document."
          color="#ec4899"
          icon={<Edit3 color="#ec4899" />}
          tools={[
            { id: 'edit', name: 'Edit PDF' }
          ]}
        />

        <CategoryCard 
          title="Security" 
          description="Encrypt your PDF with a password. Remove passwords or redact sensitive info."
          color="#64748b"
          icon={<Shield color="#64748b" />}
          tools={[
            { id: 'security', name: 'Protect & Redact' }
          ]}
        />

        <CategoryCard 
          title="Sign & Forms" 
          description="Sign yourself or request signatures. Create and fill interactive PDF forms."
          color="#06b6d4"
          icon={<PenTool color="#06b6d4" />}
          tools={[
            { id: 'forms', name: 'E-Sign & Forms' }
          ]}
        />

        <CategoryCard 
          title="Stamps & Labels" 
          description="Add page numbers, watermarks, headers, footers and Bates numbering."
          color="#84cc16"
          icon={<Stamp color="#84cc16" />}
          tools={[
            { id: 'stamps', name: 'Add Watermark' }
          ]}
        />

        <CategoryCard 
          title="Optimize" 
          description="Reduce file size while optimizing for maximal PDF quality."
          color="#14b8a6"
          icon={<Minimize2 color="#14b8a6" />}
          tools={[
            { id: 'compress', name: 'Compress PDF' }
          ]}
        />

        <CategoryCard 
          title="Crop & Resize" 
          description="Trim PDF margins, change page size and set up N-up document layouts."
          color="#d946ef"
          icon={<Crop color="#d946ef" />}
          tools={[
            { id: 'crop', name: 'Crop PDF' }
          ]}
        />

        <CategoryCard 
          title="Advanced Tools" 
          description="Repair broken PDFs, extract embedded images, compare and edit metadata."
          color="#f97316"
          icon={<Wrench color="#f97316" />}
          tools={[
            { id: 'repair', name: 'Repair PDF' },
            { id: 'meta', name: 'Metadata & Compare' }
          ]}
        />
      </motion.div>
    </motion.div>
  )
}
