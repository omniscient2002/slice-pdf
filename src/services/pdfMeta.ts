import type { PdfFile, SplitResult } from '../types'

export interface PdfMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
}

export async function getPdfMetadata(file: File): Promise<PdfMetadata> {
  const { PDFDocument } = await import('pdf-lib')
  const source = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: false })
  
  return {
    title: source.getTitle() || '',
    author: source.getAuthor() || '',
    subject: source.getSubject() || '',
    keywords: source.getKeywords() || '',
    creator: source.getCreator() || '',
    producer: source.getProducer() || ''
  }
}

export async function setPdfMetadata(item: PdfFile, meta: PdfMetadata, progress?: (value: number) => void): Promise<SplitResult[]> {
  const { PDFDocument } = await import('pdf-lib')
  const source = await PDFDocument.load(await item.file.arrayBuffer(), { ignoreEncryption: false })
  
  if (meta.title) source.setTitle(meta.title)
  if (meta.author) source.setAuthor(meta.author)
  if (meta.subject) source.setSubject(meta.subject)
  if (meta.keywords) source.setKeywords([meta.keywords])
  if (meta.creator) source.setCreator(meta.creator)
  if (meta.producer) source.setProducer(meta.producer)
  
  progress?.(0.5)
  const bytes = await source.save()
  progress?.(1.0)
  
  return [{
    id: crypto.randomUUID(),
    fileId: item.id,
    name: `${item.name.replace(/\.pdf$/i, '')}_meta.pdf`,
    start: 1,
    end: item.pages,
    bytes
  }]
}
