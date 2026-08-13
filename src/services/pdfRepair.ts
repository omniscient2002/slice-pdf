import type { PdfFile, SplitResult } from '../types'

export async function repairPdf(item: PdfFile, progress?: (value: number) => void): Promise<SplitResult[]> {
  const { PDFDocument } = await import('pdf-lib')
  // By loading and ignoring encryption/errors as much as possible, and re-saving,
  // pdf-lib can sometimes salvage the structure of a corrupted PDF.
  const source = await PDFDocument.load(await item.file.arrayBuffer(), { 
    ignoreEncryption: true 
  })
  
  progress?.(0.5);

  const bytes = await source.save({ useObjectStreams: false });
  progress?.(1.0);
  
  return [{
    id: crypto.randomUUID(),
    fileId: item.id,
    name: `${item.name.replace(/\.pdf$/i, '')}_repaired.pdf`,
    start: 1,
    end: item.pages,
    bytes
  }]
}
