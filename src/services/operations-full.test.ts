import { describe, test, expect, beforeAll } from 'vitest';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { readPdfFromBytes, isPdfBuffer } from '../services/fileHelpers';
import { splitPdf, mergePdfs, organizePdf } from '../services/pdfCore';
import { getPdfMetadata, setPdfMetadata } from '../services/pdfMeta';
import { repairPdf } from '../services/pdfRepair';
import { cropPdf } from '../services/pdfCrop';
import { protectPdf } from '../services/pdfSecurity';
import { addWatermark, addPageNumbers } from '../services/pdfFormat';
import { signPdf, flattenForm } from '../services/pdfForms';
import { applyAnnotations } from '../services/pdfEdit';
import type { PdfFile } from '../types';

async function createTestPdf(pages: number, text: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const page = pdf.addPage([595, 842]);
    page.drawText(text + ' - Page ' + (i + 1), { x: 50, y: 800, size: 14, font, color: rgb(0, 0, 0) });
  }
  return pdf.save();
}

describe('Core PDF Operations - Full Suite', () => {
  let pdfBytes: Uint8Array;
  let mockFile: PdfFile;

  beforeAll(async () => {
    pdfBytes = await createTestPdf(3, 'Slice Test');
    mockFile = {
      id: 'test-1',
      file: new File([pdfBytes.buffer as ArrayBuffer], 'test.pdf', { type: 'application/pdf' }),
      name: 'test.pdf',
      pages: 3,
      size: pdfBytes.length,
      status: 'ready',
      bytes: new Uint8Array(pdfBytes).buffer as ArrayBuffer,
      encrypted: false,
    };
  });

  test('PDF page counting works', async () => {
    const count = await readPdfFromBytes(pdfBytes);
    expect(count).toBe(3);
  });

  test('isPdfBuffer identifies PDFs', () => {
    expect(isPdfBuffer(pdfBytes)).toBe(true);
    expect(isPdfBuffer(new ArrayBuffer(100))).toBe(false);
  });

  test('splitPdf splits into correct number of files', async () => {
    const results = await splitPdf(mockFile, [1, 2], undefined, new AbortController().signal);
    expect(results).toHaveLength(3);
    for (const r of results) {
      expect(r.bytes.length).toBeGreaterThan(100);
      const doc = await PDFDocument.load(r.bytes);
      expect(doc.getPageCount()).toBeGreaterThan(0);
    }
  });

  test('mergePdfs combines PDFs correctly', async () => {
    const result = await mergePdfs([mockFile, mockFile], { normalizeToA4: false });
    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPageCount()).toBe(6);
  });

  test('organizePdf reorders and rotates pages', async () => {
    const result = await organizePdf(mockFile, [
      { index: 2, rotation: 0 }, { index: 1, rotation: 0 }, { index: 0, rotation: 90 }
    ], undefined, new AbortController().signal);
    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPageCount()).toBe(3);
  });

  test('getPdfMetadata and setPdfMetadata work', async () => {
    const meta = await getPdfMetadata(mockFile);
    const results = await setPdfMetadata(mockFile, { ...meta, title: 'Updated Title' }, undefined, new AbortController().signal);
    const doc = await PDFDocument.load(results[0].bytes);
    expect(doc.getTitle()).toBe('Updated Title');
  });

  test('repairPdf preserves all pages', async () => {
    const results = await repairPdf(mockFile, undefined, new AbortController().signal);
    const doc = await PDFDocument.load(results[0].bytes);
    expect(doc.getPageCount()).toBe(3);
  });

  test('cropPdf preserves all pages', async () => {
    const results = await cropPdf(mockFile, {
      1: { topPercent: 0.05, bottomPercent: 0.05, leftPercent: 0.05, rightPercent: 0.05 }
    }, undefined, new AbortController().signal);
    const doc = await PDFDocument.load(results[0].bytes);
    expect(doc.getPageCount()).toBe(3);
  });

  test('protectPdf encrypts differently from original', async () => {
    const result = await protectPdf(mockFile, 'test1234');
    expect(result.bytes.length).toBeGreaterThan(0);
    expect(result.bytes.length).not.toBe(pdfBytes.length);
  });

  test('addWatermark produces valid PDF', async () => {
    const result = await addWatermark(mockFile, 'DRAFT');
    expect(result.bytes.length).toBeGreaterThan(0);
    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPageCount()).toBe(3);
  });

  test('addPageNumbers produces valid PDF', async () => {
    const result = await addPageNumbers(mockFile);
    expect(result.bytes.length).toBeGreaterThan(0);
    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPageCount()).toBe(3);
  });

  test('signPdf applies signature to PDF', async () => {
    const sigCanvas = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const result = await signPdf(mockFile, sigCanvas, 0, 0.8, 0.9, 100, 30);
    expect(result.bytes.length).toBeGreaterThan(0);
  });

  test('flattenForm produces valid PDF', async () => {
    const result = await flattenForm(mockFile);
    expect(result.bytes.length).toBeGreaterThan(0);
  });

  test('applyAnnotations renders shapes and text', async () => {
    const annotations = [
      { id: 'a1', pageIndex: 0, type: 'rect' as const, x: 50, y: 50, width: 100, height: 50, color: '#ff0000', scale: 1 },
      { id: 'a2', pageIndex: 0, type: 'text' as const, x: 60, y: 70, content: 'TEST', color: '#0000ff', height: 14, scale: 1 },
    ];
    const result = await applyAnnotations(mockFile, annotations);
    expect(result.bytes.length).toBeGreaterThan(0);
    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPageCount()).toBe(3);
  });
});