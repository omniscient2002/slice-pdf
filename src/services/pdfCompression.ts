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

  const payload: CompressPayload = {
    id: item.id,
    name: item.name,
    pages: item.pages,
    bytes: new Uint8Array(item.bytes || await item.file.arrayBuffer()),
    size: item.size
  }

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
