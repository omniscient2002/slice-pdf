import type { PdfFile, ProcessedOutput } from '../types'
import { loadPdfDocument } from './fileHelpers'

export interface PdfMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
}

export async function getPdfMetadata(file: PdfFile): Promise<PdfMetadata> {
  const { PDFDocument } = await import('pdf-lib')
  const source = await loadPdfDocument(file)
  
  return {
    title: source.getTitle() || '',
    author: source.getAuthor() || '',
    subject: source.getSubject() || '',
    keywords: source.getKeywords() || '',
    creator: source.getCreator() || '',
    producer: source.getProducer() || ''
  }
}

export async function setPdfMetadata(item: PdfFile, meta: PdfMetadata, progress?: (value: number) => void, signal?: AbortSignal): Promise<ProcessedOutput[]> {
  const source = await loadPdfDocument(item)
  if (signal?.aborted) throw new Error('Aborted')
  
  if (meta.title) source.setTitle(meta.title)
  if (meta.author) source.setAuthor(meta.author)
  if (meta.subject) source.setSubject(meta.subject)
  if (meta.keywords) {
    const keywords = meta.keywords.split(',').map(s => s.trim()).filter(Boolean)
    if (keywords.length) source.setKeywords(keywords)
  }
  if (meta.creator) source.setCreator(meta.creator)
  if (meta.producer) source.setProducer(meta.producer)
  
  progress?.(0.5)
  const bytes = await source.save()
  progress?.(1.0)
  
  return [{
    id: crypto.randomUUID(),
    fileId: item.id,
    name: `${item.name.replace(/\.pdf$/i, '')}_meta.pdf`,
    bytes
  }]
}
