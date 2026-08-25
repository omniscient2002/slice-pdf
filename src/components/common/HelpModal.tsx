import { Modal } from './Modal'

const HELP_CONTENT: Record<string, { title: string; tips: string[]; limitations?: string[] }> = {
  split: {
    title: 'How Split works',
    tips: [
      'Add a PDF and select the pages where you want to split.',
      'Each split point creates a separate PDF file.',
      'Use "Split Every N Pages" for automatic chunking.'
    ],
    limitations: ['Encrypted PDFs must be unlocked first using the Protect tool.']
  },
  merge: {
    title: 'How Merge works',
    tips: [
      'Add multiple PDFs and reorder them by dragging.',
      'All pages are combined into a single PDF in the order shown.',
      'Use "Normalize to A4" to resize all pages to a uniform size.'
    ]
  },
  organize: {
    title: 'How Organize works',
    tips: [
      'Drag pages to reorder them.',
      'Rotate, duplicate, or delete individual pages.',
      'Press Ctrl+Z to undo the last change.'
    ]
  },
  convert: {
    title: 'How Convert works',
    tips: [
      'Convert PDFs to Word, Excel, PowerPoint, JPG, HTML, or text.',
      'Convert Word, Excel, PowerPoint, or JPG files to PDF.',
      'Select the conversion direction first, then add your file.'
    ],
    limitations: [
      'Word/Excel→PDF extracts text only — formatting, images, and charts are not preserved.',
      'PDF→Word produces plain text, not a fully formatted document.'
    ]
  },
  scan: {
    title: 'How Scan & OCR works',
    tips: [
      'Use the camera to scan documents — the scanner auto-detects edges and crops.',
      'Choose between Fast PDF (image-only) and OCR PDF (searchable text).',
      'Select the OCR language for best accuracy on non-English documents.'
    ],
    limitations: [
      'OCR accuracy depends on image quality and language complexity.',
      'Offline OCR uses bundled language data for English, Spanish, and French.'
    ]
  },
  edit: {
    title: 'How Edit & Annotate works',
    tips: [
      'Add text, rectangles, circles, highlights, and freehand drawings.',
      'Click anywhere on the page preview to place annotations.',
      'Annotations are flattened into the PDF when you click "Apply to File".'
    ],
    limitations: ['Annotations are burned into the PDF — they cannot be removed after applying.']
  },
  security: {
    title: 'How Protect works',
    tips: [
      'Encrypt a PDF with a password to prevent unauthorized access.',
      'Remove encryption from a password-protected PDF using the Unlock mode.'
    ],
    limitations: ['You must know the current password to unlock a protected PDF.']
  },
  forms: {
    title: 'How Sign & Forms works',
    tips: [
      'Draw your signature in the signature pad.',
      'Click anywhere on the PDF preview to position the signature.',
      'Use "Flatten Form" to bake interactive form fields into the document.'
    ]
  },
  stamps: {
    title: 'How Stamps works',
    tips: [
      'Add text stamps (e.g., "CONFIDENTIAL", "DRAFT") to your PDF.',
      'Choose position, color, and opacity for each stamp.'
    ]
  },
  compress: {
    title: 'How Compress works',
    tips: [
      'Low compression is a lossless re-save — it cleans up without quality loss.',
      'Medium/High compression rasterizes pages as images at reduced quality.',
      'If compression cannot reduce the file size, the original is returned.'
    ],
    limitations: ['Highly compressed PDFs may lose text selectability.']
  },
  crop: {
    title: 'How Crop works',
    tips: [
      'Draw a crop rectangle on the page preview.',
      'Apply the crop to all pages or just the current page.'
    ]
  },
  repair: {
    title: 'How Repair works',
    tips: [
      'Re-saves a corrupted PDF to attempt structural recovery.',
      'Not all damaged files can be repaired.'
    ]
  },
  meta: {
    title: 'How Metadata works',
    tips: [
      'View and edit the PDF title, author, subject, and keywords.',
      'Clear metadata to remove identifying information.'
    ]
  },
  batchScan: {
    title: 'How Batch Scan works',
    tips: [
      'Scan multiple documents in sequence using the camera.',
      'Stage each document after scanning, then set a target file size.',
      'All documents are compressed and packaged into a single ZIP file.'
    ]
  }
}

interface HelpModalProps {
  toolId: string | null
  onClose: () => void
}

export function HelpModal({ toolId, onClose }: HelpModalProps) {
  const content = toolId ? HELP_CONTENT[toolId] : null
  if (!content) return null

  return (
    <Modal open={!!toolId} title={content.title} onClose={onClose} ariaLabelledBy="help-title">
      <div style={{ color: 'var(--text-secondary)', lineHeight: 1.6, fontSize: 'var(--font-sm)' }}>
        <h4 style={{ margin: '0 0 var(--space-2)', color: 'var(--text-primary)', fontSize: 'var(--font-base)' }}>
          Tips
        </h4>
        <ul style={{ margin: '0 0 var(--space-4)', paddingLeft: 'var(--space-5)' }}>
          {content.tips.map((tip, i) => (
            <li key={i} style={{ marginBottom: 'var(--space-2)' }}>{tip}</li>
          ))}
        </ul>
        {content.limitations && content.limitations.length > 0 && (
          <>
            <h4 style={{ margin: '0 0 var(--space-2)', color: 'var(--color-danger)', fontSize: 'var(--font-base)' }}>
              Limitations
            </h4>
            <ul style={{ margin: 0, paddingLeft: 'var(--space-5)' }}>
              {content.limitations.map((lim, i) => (
                <li key={i} style={{ marginBottom: 'var(--space-2)' }}>{lim}</li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="modal-actions" style={{ marginTop: 'var(--space-5)' }}>
        <button className="primary" onClick={onClose} style={{ width: '100%', justifyContent: 'center' }}>
          Got it
        </button>
      </div>
    </Modal>
  )
}
