import { motion, Variants } from 'framer-motion'
import { Scissors, Files, ArrowLeftRight, FileType2, ScanLine, Edit3, Shield, PenTool, Stamp } from 'lucide-react'

export function HelpView() {
  const container: Variants = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { staggerChildren: 0.1 } }
  }
  const item: Variants = {
    hidden: { opacity: 0, x: -20 },
    show: { opacity: 1, x: 0, transition: { type: 'spring', stiffness: 300, damping: 24 } }
  }

  const features = [
    { icon: <Scissors />, title: 'Split & Merge', desc: 'Visually place cut boundaries to separate pages, or drag-and-drop multiple PDFs to stack them together.' },
    { icon: <ArrowLeftRight />, title: 'Organize Pages', desc: 'Rotate, duplicate, delete, and reorder individual pages in a visual thumbnail grid.' },
    { icon: <FileType2 />, title: 'Format Conversions', desc: 'Instantly convert between PDF, Word (DOCX), Excel (XLSX), PowerPoint, HTML, Text, and Images.' },
    { icon: <ScanLine />, title: 'Scanner & OCR', desc: 'Use your device camera to scan documents, apply high-contrast filters, and use our Optical Character Recognition (OCR) engine to make the text fully searchable.' },
    { icon: <Edit3 />, title: 'Edit & Annotate', desc: 'Draw shapes, highlight text, and inject native text blocks directly onto the PDF canvas.' },
    { icon: <Shield />, title: 'Protect & Sign', desc: 'Securely encrypt your PDFs with a password, draw digital signatures, and flatten interactive forms.' },
    { icon: <Stamp />, title: 'Stamps & Layouts', desc: 'Batch apply diagonal watermarks and inject page numbers across your documents.' }
  ]

  return (
    <div className="helpContainer">
      <motion.div variants={container} initial="hidden" animate="show">
        <motion.h1 variants={item} className="help-hero-title">Welcome to Slice.</motion.h1>
        <motion.p variants={item} className="help-hero-subtitle">Your Complete Client-Side PDF Super Suite.</motion.p>
        
        <motion.div variants={item} className="help-privacy-callout">
          <p className="help-privacy-text">
            <strong>Privacy-First Architecture.</strong> All of our tools process your documents entirely locally in your browser—your files are never uploaded to any server.
          </p>
        </motion.div>

        <div className="help-feature-list">
          {features.map((feature, i) => (
            <motion.div key={i} variants={item} className="helpSection help-feature-item">
              <div className="help-feature-icon">
                {feature.icon}
              </div>
              <div>
                <h3 className="help-feature-title">{feature.title}</h3>
                <p className="help-feature-desc">{feature.desc}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </motion.div>
    </div>
  )
}
