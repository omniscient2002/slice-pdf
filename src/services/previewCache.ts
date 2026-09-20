/**
 * Tiny cache for shared PDF.js preview documents.
 *
 * This lives in its own module (with no PDF.js import) so that components which
 * only need to *forget* a preview — e.g. the shared ToolFooter, used by every
 * tool — do not pull the whole PDF engine into their module graph. Keeping
 * `forgetPreview` here removes ~320 KB of pdf.js/pdf-lib from first load.
 */
const documents = new WeakMap<File, Promise<any>>()

export function getCachedPreview(file: File): Promise<any> | undefined {
  return documents.get(file)
}

export function setCachedPreview(file: File, promise: Promise<any>): void {
  documents.set(file, promise)
}

/** Release the cached PDF document when the user removes it from the queue. */
export function forgetPreview(file: File): void {
  const promise = documents.get(file)
  documents.delete(file)
  promise?.then((document) => document.cleanup()).catch(() => {})
}
