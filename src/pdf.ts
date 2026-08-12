import type { PdfFile, SplitResult } from './types'

export async function readPdf(file: File): Promise<number> { const { PDFDocument } = await import('pdf-lib'); return (await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: false })).getPageCount() }
export async function splitPdf(item: PdfFile, points: number[], progress?: (value: number) => void): Promise<SplitResult[]> {
  const { PDFDocument } = await import('pdf-lib')
  const source = await PDFDocument.load(await item.file.arrayBuffer())
  const boundaries = [0, ...points, item.pages]
  const results: SplitResult[] = []
  for (let index = 0; index < boundaries.length - 1; index += 1) {
    const start = boundaries[index] + 1; const end = boundaries[index + 1]
    const output = await PDFDocument.create()
    const copiedPages = await output.copyPages(source, Array.from({ length: end - start + 1 }, (_, page) => page + start - 1))
    copiedPages.forEach((page) => output.addPage(page))
    results.push({ id: crypto.randomUUID(), fileId: item.id, name: `${item.name.replace(/\.pdf$/i, '')}_pages_${start}-${end}.pdf`, start, end, bytes: await output.save() })
    progress?.((index + 1) / (boundaries.length - 1))
  }
  return results
}
export function download(name: string, bytes: Uint8Array, type = 'application/pdf') { const content = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer; const url = URL.createObjectURL(new Blob([content], { type })); const link = document.createElement('a'); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 500) }
