import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import type { PdfFile, ProcessedOutput, AnnotationItem } from '../types'

function hexToRgb(hex: string) {
  const c = hex.replace('#', '')
  return rgb(
    parseInt(c.substr(0, 2), 16) / 255,
    parseInt(c.substr(2, 2), 16) / 255,
    parseInt(c.substr(4, 2), 16) / 255
  )
}

/**
 * Applies a list of annotations to the given PDF document.
 * Assumes the annotation coordinates come from a UI where (0,0) is top-left,
 * and converts them to pdf-lib's (0,0) at bottom-left coordinate system.
 */
export async function applyAnnotations(
  file: PdfFile, 
  annotations: AnnotationItem[]
): Promise<ProcessedOutput> {
  const pdf = await PDFDocument.load(await file.file.arrayBuffer())
  const helveticaFont = await pdf.embedFont(StandardFonts.Helvetica)
  
  const pages = pdf.getPages()
  
  for (const ann of annotations) {
    if (ann.pageIndex < 1 || ann.pageIndex > pages.length) continue
    
    // pageIndex is 1-indexed from the UI
    const page = pages[ann.pageIndex - 1]
    const { width, height } = page.getSize()
    
    // Invert Y coordinate
    // UI gives us X, Y (top-left). pdf-lib wants X, Y (bottom-left)
    const pdfY = height - ann.y - (ann.height || 0)
    
    const color = ann.color ? hexToRgb(ann.color) : rgb(0,0,0)
    const opacity = ann.opacity ?? 1
    
    switch (ann.type) {
      case 'text':
        page.drawText(ann.content || '', {
          x: ann.x,
          y: pdfY,
          size: ann.height || 16, // using height as font size
          font: helveticaFont,
          color,
          opacity
        })
        break
        
      case 'rect':
        page.drawRectangle({
          x: ann.x,
          y: pdfY,
          width: ann.width || 0,
          height: ann.height || 0,
          color,
          opacity
        })
        break
        
      case 'circle':
        page.drawEllipse({
          x: ann.x + (ann.width || 0) / 2, // ellipse center X
          y: pdfY + (ann.height || 0) / 2, // ellipse center Y
          xScale: (ann.width || 0) / 2,
          yScale: (ann.height || 0) / 2,
          color,
          opacity
        })
        break
        
      case 'line':
        // For lines, width and height represent the vector from x,y
        page.drawLine({
          start: { x: ann.x, y: height - ann.y },
          end: { x: ann.x + (ann.width || 0), y: height - (ann.y + (ann.height || 0)) },
          color,
          thickness: 2,
          opacity
        })
        break
        
      case 'highlight':
      case 'draw':
        if (ann.content?.startsWith('M')) {
          page.drawSvgPath(ann.content, {
            x: 0,
            y: height,
            borderColor: color,
            borderWidth: ann.type === 'highlight' ? 24 : 4,
            opacity: ann.type === 'highlight' ? 0.3 : opacity,
            borderOpacity: ann.type === 'highlight' ? 0.3 : opacity
          })
        }
        // Handle legacy rectangle highlights
        else if (ann.type === 'highlight') {
          page.drawRectangle({
            x: ann.x,
            y: pdfY,
            width: ann.width || 0,
            height: ann.height || 0,
            color,
            opacity: 0.3
          })
        }
        break
        
      case 'image':
        if (ann.content) {
          const imgBuffer = await fetch(ann.content).then(res => res.arrayBuffer())
          const image = ann.content.includes('png') ? await pdf.embedPng(imgBuffer) : await pdf.embedJpg(imgBuffer)
          page.drawImage(image, {
            x: ann.x,
            y: pdfY,
            width: ann.width,
            height: ann.height,
            opacity
          })
        }
        break
    }
  }
  
  const bytes = await pdf.save()
  
  return {
    id: crypto.randomUUID(),
    name: `annotated_${file.name}`,
    bytes,
    type: 'application/pdf'
  }
}
