import { describe, it, expect } from 'vitest'
import { loadPdfDocument, formatBytes, isPdfBuffer } from './fileHelpers'
import { PDFDocument } from 'pdf-lib'

describe('fileHelpers', () => {
  describe('formatBytes', () => {
    it('formats bytes correctly', () => {
      expect(formatBytes(0)).toBe('0 B')
      expect(formatBytes(1024)).toBe('1 KB')
      expect(formatBytes(1048576)).toBe('1 MB')
    })
  })

  describe('loadPdfDocument', () => {
    it('loads PDF from item.bytes when available', async () => {
      const pdf = await PDFDocument.create()
      const page = pdf.addPage()
      const bytes = await pdf.save()
      
      // Mock PdfFile object
      const item: any = {
        bytes: bytes,
        file: new File([bytes as any], 'test.pdf', { type: 'application/pdf' })
      }
      
      const loadedDoc = await loadPdfDocument(item)
      expect(loadedDoc.getPageCount()).toBe(1)
    })
    
    it('loads PDF from item.file.arrayBuffer when bytes is undefined', async () => {
      const pdf = await PDFDocument.create()
      pdf.addPage()
      const bytes = await pdf.save()
      
      const item: any = {
        bytes: undefined,
        file: new File([bytes as any], 'test.pdf', { type: 'application/pdf' })
      }
      
      const loadedDoc = await loadPdfDocument(item)
      expect(loadedDoc.getPageCount()).toBe(1)
    })
  })

  describe('isPdfBuffer', () => {
    it('returns true for a PDF header', () => {
      const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])
      expect(isPdfBuffer(bytes)).toBe(true)
    })

    it('returns false for non-PDF bytes', () => {
      const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      expect(isPdfBuffer(bytes)).toBe(false)
    })

    it('returns false for empty buffers', () => {
      expect(isPdfBuffer(new ArrayBuffer(0))).toBe(false)
    })
  })
})
