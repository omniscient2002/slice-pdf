import type { PdfFile, ProcessedOutput, CropOptions } from '../types'
import { loadPdfDocument } from './fileHelpers'

export type { CropOptions }

/** Returns the width/height (in points) of every page, in order. */
export async function getPageDimensions(item: PdfFile): Promise<{ width: number; height: number }[]> {
  const source = await loadPdfDocument(item)
  return source.getPages().map((page) => {
    const { width, height } = page.getSize()
    return { width, height }
  })
}

/**
 * Crop every page of a PDF. `optionsByPage` maps a 1-based page number to the
 * crop for that page; pages without an entry are left untouched.
 */
export async function cropPdf(
  item: PdfFile,
  optionsByPage: Record<number, CropOptions>,
  progress?: (value: number) => void,
  signal?: AbortSignal,
): Promise<ProcessedOutput[]> {
  const source = await loadPdfDocument(item)
  
  const pages = source.getPages();

  for (let i = 0; i < pages.length; i++) {
    if (signal?.aborted) throw new Error('Aborted')
    const page = pages[i];
    const options = optionsByPage[i + 1]
    if (!options) { progress?.((i + 1) / pages.length); continue }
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
