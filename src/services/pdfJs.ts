let pdfjsLibInstance: any = null

export async function getPdfJs() {
  if (pdfjsLibInstance) return pdfjsLibInstance
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs')
  // In the browser, point pdf.js at the Vite-bundled worker file. In Node
  // (tests), leave it unset so the fake worker resolves relative to pdf.mjs.
  if (typeof window !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString()
  }
  pdfjsLibInstance = pdfjsLib
  return pdfjsLib
}
