import type { PdfFile, ProcessedOutput } from '../types'
import { loadPdfDocument } from './fileHelpers'

export async function repairPdf(item: PdfFile, progress?: (value: number) => void, signal?: AbortSignal): Promise<ProcessedOutput[]> {
  const { PDFDocument } = await import('pdf-lib')
  // By loading and ignoring encryption/errors as much as possible, and re-saving,
  // pdf-lib can sometimes salvage the structure of a corrupted PDF.
  const source = await loadPdfDocument(item, { ignoreEncryption: true })
  if (signal?.aborted) throw new Error('Aborted')

  progress?.(0.5);

  // Repair is best-effort: unrecoverable page content is dropped silently by the
  // underlying parser, so "repaired" can quietly mean "shorter". Count pages
  // first, then re-read the saved output and report any loss honestly rather
  // than presenting a truncated file as a successful repair.
  const pagesBefore = source.getPageCount()

  const bytes = await source.save({ useObjectStreams: false });

  const warnings: string[] = []
  try {
    const reparsed = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
    const pagesAfter = reparsed.getPageCount()
    if (pagesAfter < pagesBefore) {
      warnings.push(
        `Recovered ${pagesAfter} of ${pagesBefore} pages. ` +
        `${pagesBefore - pagesAfter} page${pagesBefore - pagesAfter !== 1 ? 's' : ''} could not be recovered and ` +
        `${pagesBefore - pagesAfter !== 1 ? 'were' : 'was'} not included.`
      )
    }
  } catch {
    warnings.push('The repaired file could not be re-opened for verification. Check it before relying on it.')
  }

  progress?.(1.0);

  return [{
    id: crypto.randomUUID(),
    fileId: item.id,
    name: `${item.name.replace(/\.pdf$/i, '')}_repaired.pdf`,
    bytes,
    warnings: warnings.length ? warnings : undefined
  }]
}
