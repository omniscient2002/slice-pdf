import type { ProcessedOutput, ScannedPage } from '../types'

// pdf-lib's default Helvetica uses WinAnsi (CP-1252). Characters outside that
// range make drawText throw, so strip them to keep the invisible text layer safe.
const WINANSI_UNDEFINED = new Set([0x81, 0x8d, 0x8f, 0x90, 0x9d])

function toWinAnsiSafe(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    const printable = code >= 0x20 && code <= 0xff
    const safe = printable
      ? (code <= 0x7e || (code >= 0xa0 && !WINANSI_UNDEFINED.has(code)))
      : false
    out += safe ? text[i] : ' '
  }
  return out
}

export async function performOcr(
  pages: ScannedPage[],
  language: string = 'eng',
  progressCb?: (status: string, p: number) => void
): Promise<ProcessedOutput> {
  const { createWorker } = await import('tesseract.js')
  const { PDFDocument, rgb } = await import('pdf-lib')

  const worker = await createWorker(language, 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr/',
    langPath: '/ocr/',
    logger: (m: any) => {
      if (progressCb && m.status === 'recognizing text') {
        progressCb('recognizing', m.progress)
      }
    }
  })

  const pdf = await PDFDocument.create()

  try {
    for (let i = 0; i < pages.length; i++) {
      const pageData = pages[i]
      if (progressCb) progressCb(`Processing page ${i + 1}/${pages.length}`, 0)

      // Perform OCR; request word-level output explicitly
      const ret = await worker.recognize(pageData.imageData, {}, { output: { words: true } } as any)

      // Embed original image by directly passing the base64 payload
      // fetch() on data URIs can fail in restrictive mobile environments
      const base64Data = pageData.imageData.split(',')[1]
      const isJpeg = pageData.imageData.startsWith('data:image/jpeg') || pageData.imageData.startsWith('data:image/jpg')
      const image = isJpeg ? await pdf.embedJpg(base64Data) : await pdf.embedPng(base64Data)

      const page = pdf.addPage([image.width, image.height])
      page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })

      // Overlay invisible text
      let words = (ret.data as any).words || []
      if (!words.length && (ret.data as any).text) {
        // Fallback: place the whole page text as one block if word boxes are unavailable
        words = [{
          text: (ret.data as any).text,
          bbox: { x0: 0, y0: 0, x1: image.width, y1: image.height * 0.1 }
        }]
      }
      for (const word of words) {
        const { text, bbox } = word
        if (!text || !bbox) continue

        // Calculate coordinates (Tesseract Y is from top, PDF-lib Y is from bottom)
        const x = bbox.x0
        const y = image.height - bbox.y1
        const height = Math.max(8, bbox.y1 - bbox.y0)

        // Use near-zero opacity so the text is selectable/searcheable but visually invisible
        try {
          page.drawText(toWinAnsiSafe(text), {
            x,
            y,
            size: height,
            color: rgb(0, 0, 0),
            opacity: 0.01
          })
        } catch {
          // Skip words that still cannot be encoded by WinAnsi.
        }
      }
    }
  } finally {
    await worker.terminate()
  }

  const bytes = await pdf.save()

  return {
    id: crypto.randomUUID(),
    name: `scanned_document.pdf`,
    bytes,
    type: 'application/pdf'
  }
}
