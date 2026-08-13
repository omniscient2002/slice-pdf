import type { PdfFile, SplitResult } from '../types'

export interface CropOptions {
  topPercent: number;    // 0.0 to 1.0
  bottomPercent: number; // 0.0 to 1.0
  leftPercent: number;   // 0.0 to 1.0
  rightPercent: number;  // 0.0 to 1.0
}

export async function cropPdf(item: PdfFile, options: CropOptions, progress?: (value: number) => void): Promise<SplitResult[]> {
  const { PDFDocument } = await import('pdf-lib')
  const source = await PDFDocument.load(await item.file.arrayBuffer(), { ignoreEncryption: false })
  
  const pages = source.getPages();

  for (let i = 0; i < pages.length; i++) {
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
    start: 1,
    end: item.pages,
    bytes
  }]
}
