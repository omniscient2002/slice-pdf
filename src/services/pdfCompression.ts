import type { PdfFile, ProcessedOutput } from '../types'
import type { CompressionLevel, CompressPayload } from './pdfCompression.worker'
import * as Comlink from 'comlink'

export type { CompressionLevel }

let workerInstance: Worker | null = null
let proxyInstance: any = null

export async function compressPdf(
  item: PdfFile, 
  level: CompressionLevel, 
  progress?: (value: number) => void, 
  signal?: AbortSignal
): Promise<ProcessedOutput[]> {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('./pdfCompression.worker.ts', import.meta.url), { type: 'module' })
    proxyInstance = Comlink.wrap<{ compressPdfWorker: any }>(workerInstance)
  }

  if (signal?.aborted) throw new Error('Aborted')

  const payload: CompressPayload = {
    id: item.id,
    name: item.name,
    pages: item.pages,
    bytes: new Uint8Array(item.bytes || await item.file.arrayBuffer()),
    size: item.size
  }

  // Comlink proxy callback
  const progressCallback = progress ? Comlink.proxy(progress) : undefined

  return new Promise(async (resolve, reject) => {
    const onAbort = () => {
      if (workerInstance) {
        workerInstance.terminate()
        workerInstance = null
        proxyInstance = null
      }
      reject(new Error('Aborted'))
    }
    
    if (signal) signal.addEventListener('abort', onAbort)

    try {
      const result = await proxyInstance.compressPdfWorker(
        payload,
        level,
        progressCallback
      )
      resolve(result)
    } catch (e) {
      reject(e)
    } finally {
      if (signal) signal.removeEventListener('abort', onAbort)
      // Release proxy memory
      if (progressCallback && (progressCallback as any)[Comlink.releaseProxy]) {
        (progressCallback as any)[Comlink.releaseProxy]()
      }
    }
  })
}
