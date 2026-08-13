import type { PdfFile } from '../types'

export async function readPdf(file: File): Promise<number> { 
  const { PDFDocument } = await import('pdf-lib'); 
  return (await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: false })).getPageCount() 
}

export async function download(name: string, bytes: Uint8Array, type = 'application/pdf') { 
  const content = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer; 
  const blob = new Blob([content], { type });

  // 1. Try Web Share API (Mobile native sharing)
  if (navigator.canShare && navigator.share) {
    const file = new File([blob], name, { type });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: name,
        });
        return; // Successfully shared
      } catch (err: any) {
        // If user cancelled, don't fallback to a generic download
        if (err.name === 'AbortError') return; 
        console.error('Web Share failed:', err);
      }
    }
  }

  // 2. Try File System Access API (Desktop specific save prompt)
  if ('showSaveFilePicker' in window) {
    try {
      const ext = name.split('.').pop() || '';
      const handle = await (window as any).showSaveFilePicker({
        suggestedName: name,
        types: [{
          description: type === 'application/pdf' ? 'PDF Document' : 'Archive',
          accept: { [type]: [`.${ext}`] },
        }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return;
    } catch (err: any) {
      // If user aborted, return
      if (err.name === 'AbortError') return;
      console.error('File System Access failed:', err);
      // Fallthrough to classic download (e.g. if SecurityError due to async delay)
    }
  }

  // 3. Classic Fallback
  const url = URL.createObjectURL(blob); 
  const link = document.createElement('a'); 
  link.href = url; 
  link.download = name; 
  link.click(); 
  setTimeout(() => URL.revokeObjectURL(url), 500) 
}
