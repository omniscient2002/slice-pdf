import type { PdfFile, ProcessedOutput } from '../types'
import { loadPdfDocument } from './fileHelpers'

export interface CropOptions {
  topPercent: number;    // 0.0 to 1.0
  bottomPercent: number; // 0.0 to 1.0
  leftPercent: number;   // 0.0 to 1.0
  rightPercent: number;  // 0.0 to 1.0
}

export async function cropPdf(item: PdfFile, options: CropOptions, progress?: (value: number) => void, signal?: AbortSignal): Promise<ProcessedOutput[]> {
  const source = await loadPdfDocument(item)
  
  const pages = source.getPages();

  for (let i = 0; i < pages.length; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const page = pages[i];
    const { width, height } = page.getSize();
    
    const cropLeft = width * options.leftPercent;
    const cropBottom = height * options.bottomPercent;
    const cropRight = width - (width * options.rightPercent);
    const cropTop = height - (height * options.topPercent);

    page.setCropBox(cropLeft, cropBottom, cropRight - cropLeft, cropTop - cropBottom);
    progress?.((i + 1) / pages.length);
  }

  const bytes = await source.save();
  return [{
    id: crypto.randomUUID(),
    fileId: item.id,
    name: `${item.name.replace(/\.pdf$/i, '')}_cropped.pdf`,
    bytes
  }]
}
