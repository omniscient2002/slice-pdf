import { createWorker } from 'tesseract.js'
import { PDFDocument, rgb } from 'pdf-lib'
import type { ProcessedOutput, ScannedPage } from '../types'

export async function performOcr(
  pages: ScannedPage[], 
  language: string = 'eng',
  progressCb?: (status: string, p: number) => void
): Promise<ProcessedOutput> {
  const worker = await createWorker(language, 1, {
    logger: (m: any) => {
      if (progressCb && m.status === 'recognizing text') {
        progressCb('recognizing', m.progress)
      }
    }
  })

  const pdf = await PDFDocument.create()

  for (let i = 0; i < pages.length; i++) {
    const pageData = pages[i]
    if (progressCb) progressCb(`Processing page ${i + 1}/${pages.length}`, 0)
    
    // Perform OCR
    const ret = await worker.recognize(pageData.imageData)
    
    // Embed original image by directly passing the base64 payload
    // fetch() on data URIs can fail in restrictive mobile environments
    const base64Data = pageData.imageData.split(',')[1]
    const image = await pdf.embedJpg(base64Data)
    
    const page = pdf.addPage([image.width, image.height])
    page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
    
    // Overlay invisible text
    const words = (ret.data as any).words || []
    for (const word of words) {
      const { text, bbox } = word
      
      // Calculate coordinates (Tesseract Y is from top, PDF-lib Y is from bottom)
      const x = bbox.x0
      const y = image.height - bbox.y1
      const width = bbox.x1 - bbox.x0
      const height = bbox.y1 - bbox.y0
      
      // We make the text completely transparent
      page.drawText(text, {
        x,
        y,
        size: height,
        color: rgb(0, 0, 0),
        opacity: 0 // Make it invisible but selectable
      })
    }
  }

  await worker.terminate()
  
  const bytes = await pdf.save()
  
  return {
    id: crypto.randomUUID(),
    name: `scanned_document.pdf`,
    bytes,
    type: 'application/pdf'
  }
}
