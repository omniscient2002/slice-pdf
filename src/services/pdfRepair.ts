import type { PdfFile, ProcessedOutput } from '../types'
import { loadPdfDocument } from './fileHelpers'

export async function repairPdf(item: PdfFile, progress?: (value: number) => void, signal?: AbortSignal): Promise<ProcessedOutput[]> {
  const { PDFDocument } = await import('pdf-lib')
  // By loading and ignoring encryption/errors as much as possible, and re-saving,
  // pdf-lib can sometimes salvage the structure of a corrupted PDF.
  const source = await loadPdfDocument(item, { ignoreEncryption: true })
  if (signal?.aborted) throw new Error('Aborted')
  
  progress?.(0.5);

  const bytes = await source.save({ useObjectStreams: false });
  progress?.(1.0);
  
  return [{
    id: crypto.randomUUID(),
    fileId: item.id,
    name: `${item.name.replace(/\.pdf$/i, '')}_repaired.pdf`,
    bytes
  }]
}
