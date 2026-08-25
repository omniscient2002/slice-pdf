let pdfjsLibInstance: any = null

export async function getPdfJs() {
  if (pdfjsLibInstance) return pdfjsLibInstance
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString()
  pdfjsLibInstance = pdfjsLib
  return pdfjsLib
}