let pdfjsLibInstance: any = null

export async function getPdfJs() {
  if (pdfjsLibInstance) return pdfjsLibInstance
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs')
  // Point pdf.js at the Vite-bundled worker file in any browser-like context,
  // including a dedicated Web Worker (where `window` is undefined but
  // `importScripts` exists). In Node (tests), leave it unset so the fake worker
  // resolves relative to pdf.mjs.
  const isBrowserLike =
    typeof window !== 'undefined' ||
    (typeof self !== 'undefined' && typeof (self as unknown as { importScripts?: unknown }).importScripts === 'function')
  if (isBrowserLike) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString()
  }
  pdfjsLibInstance = pdfjsLib
  return pdfjsLib
}
