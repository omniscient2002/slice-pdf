import type { PdfFile } from '../types'

export async function readPdf(file: File): Promise<number> { 
  const { PDFDocument } = await import('pdf-lib'); 
  return (await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: false })).getPageCount() 
}

export function download(name: string, bytes: Uint8Array, type = 'application/pdf') { 
  const content = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer; 
  const url = URL.createObjectURL(new Blob([content], { type })); 
  const link = document.createElement('a'); 
  link.href = url; 
  link.download = name; 
  link.click(); 
  setTimeout(() => URL.revokeObjectURL(url), 500) 
}
