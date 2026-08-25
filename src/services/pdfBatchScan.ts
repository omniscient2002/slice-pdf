import JSZip from 'jszip'

// Helper to load image
const loadImage = (url: string): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = url
  })
}

interface CompressedImage {
  dataUrl: string
  originalWidth: number
  originalHeight: number
}

// Compress a single image to hit a target byte size
async function compressImageToTarget(
  imgUrl: string,
  targetBytes: number
): Promise<CompressedImage> {
  const img = await loadImage(imgUrl)
  const originalWidth = img.width
  const originalHeight = img.height

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!

  // Draw image once to ensure we have a data URL (not a blob/http URL)
  canvas.width = originalWidth
  canvas.height = originalHeight
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  let currentDataUrl = canvas.toDataURL('image/jpeg', 1.0)

  // Starting parameters
  let quality = 0.8
  let scale = 1.0

  // Iterative compression loop
  let iterations = 0
  while (iterations < 10) {
    canvas.width = originalWidth * scale
    canvas.height = originalHeight * scale

    // Convert to grayscale for better legibility at low quality
    ctx.filter = 'grayscale(100%)'
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

    currentDataUrl = canvas.toDataURL('image/jpeg', quality)

    // Check approximate byte size of base64 (length * 0.75)
    const currentBytes = currentDataUrl.length * 0.75

    if (currentBytes <= targetBytes) {
      break
    }

    // Aggressively reduce if too large
    if (currentBytes > targetBytes * 2) {
      scale *= 0.8
    } else {
      quality -= 0.15
    }

    if (quality < 0.1) quality = 0.1
    if (scale < 0.2) scale = 0.2

    iterations++
  }

  return { dataUrl: currentDataUrl, originalWidth, originalHeight }
}

// Build a PDF from compressed images
export async function buildTargetCompressedPdf(
  imageUrls: string[],
  targetKb: number
): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib')
  const pdfDoc = await PDFDocument.create()
  const targetBytes = targetKb * 1024
  
  // Allocate target bytes evenly across pages (minus ~10KB overhead for PDF structure)
  const availableBytes = Math.max(1024, targetBytes - 10000)
  const targetBytesPerPage = availableBytes / imageUrls.length

  for (const url of imageUrls) {
    const compressed = await compressImageToTarget(url, targetBytesPerPage)
    const imgBytes = Uint8Array.from(atob(compressed.dataUrl.split(',')[1]), c => c.charCodeAt(0))

    const pdfImage = await pdfDoc.embedJpg(imgBytes)
    // Keep the PDF page at the original captured dimensions so it matches the scanned photo
    const page = pdfDoc.addPage([compressed.originalWidth, compressed.originalHeight])
    page.drawImage(pdfImage, {
      x: 0,
      y: 0,
      width: compressed.originalWidth,
      height: compressed.originalHeight,
    })
  }

  return await pdfDoc.save()
}

// Package multiple PDFs into a ZIP
export async function packagePdfsToZip(
  files: { name: string, bytes: Uint8Array }[]
): Promise<Uint8Array> {
  const zip = new JSZip()
  const seen = new Map<string, number>()
  for (const f of files) {
    // Ensure .pdf extension
    const base = f.name.toLowerCase().endsWith('.pdf') ? f.name : `${f.name}.pdf`
    let filename = base
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    if (count > 0) {
      const dot = base.lastIndexOf('.')
      filename = dot > 0 ? `${base.slice(0, dot)}_${count}${base.slice(dot)}` : `${base}_${count}`
    }
    zip.file(filename, f.bytes)
  }
  return await zip.generateAsync({ type: 'uint8array' })
}
