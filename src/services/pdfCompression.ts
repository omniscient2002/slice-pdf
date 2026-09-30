import type { PdfFile, ProcessedOutput } from '../types'
import type { CompressionLevel, CompressPayload } from './pdfCompression.worker'
import * as Comlink from 'comlink'

export type { CompressionLevel }

export async function compressPdf(
  item: PdfFile, 
  level: CompressionLevel, 
  progress?: (value: number) => void, 
  signal?: AbortSignal
): Promise<ProcessedOutput[]> {
  if (signal?.aborted) throw new Error('Aborted')

  // No Web Worker here — a server render, or a test run under Node. The work
  // itself is a plain async function, so run it inline rather than fail: a
  // missing worker is a performance detail, not a reason to refuse the job.
  if (typeof Worker === 'undefined') {
    const { compressPdfWorker } = await import('./pdfCompression.worker')
    return compressPdfWorker(await payloadFor(item), level, progress)
  }

  // Dedicated worker per call so aborting one compression never cancels a
  // concurrent job, and the worker is always torn down when done.
  const worker = new Worker(new URL('./pdfCompression.worker.ts', import.meta.url), { type: 'module' })
  const proxy = Comlink.wrap<{ compressPdfWorker: any }>(worker)
  const progressCallback = progress ? Comlink.proxy(progress) : undefined
  let cleanedUp = false

  const cleanup = () => {
    if (cleanedUp) return
    cleanedUp = true
    if (progressCallback && (progressCallback as any)[Comlink.releaseProxy]) {
      (progressCallback as any)[Comlink.releaseProxy]()
    }
    worker.terminate()
  }

  if (signal?.aborted) {
    cleanup()
    throw new Error('Aborted')
  }

  const payload = await payloadFor(item)

  try {
    return await new Promise<ProcessedOutput[]>((resolve, reject) => {
      const onAbort = () => {
        cleanup()
        reject(new Error('Aborted'))
      }
      if (signal) signal.addEventListener('abort', onAbort)

      proxy.compressPdfWorker(payload, level, progressCallback)
        .then((result: ProcessedOutput[]) => {
          if (signal) signal.removeEventListener('abort', onAbort)
          resolve(result)
        })
        .catch((e: unknown) => {
          if (signal) signal.removeEventListener('abort', onAbort)
          reject(e)
        })
    })
  } finally {
    cleanup()
  }
}

/** Everything the worker needs, and nothing that cannot cross a boundary. */
async function payloadFor(item: PdfFile): Promise<CompressPayload> {
  const raw = item.bytes ?? (await item.file.arrayBuffer())
  return {
    id: item.id,
    name: item.name,
    pages: item.pages,
    bytes: raw instanceof ArrayBuffer ? new Uint8Array(raw) : new Uint8Array(raw),
    size: item.size || (raw as ArrayBuffer).byteLength,
  }
}
