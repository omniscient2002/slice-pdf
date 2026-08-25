import type { PdfFile } from '../types'
import type { LoadOptions } from 'pdf-lib'
import { Capacitor } from '@capacitor/core'
import { toast } from 'sonner'

/** Android-safe file size limit to avoid OOM on low-memory WebViews. */
export function getMaxFileSize(): number {
  if (Capacitor.isNativePlatform()) {
    return 25 * 1024 * 1024 // 25 MB
  }
  // Web/desktop: keep the original 100 MB cap.
  return 100 * 1024 * 1024
}

export function formatBytes(bytes: number, decimals = 2) {
  if (!+bytes) return '0 B'
  const k = 1024
  const dm = decimals < 0 ? 0 : decimals
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`
}

export async function loadPdfDocument(item: PdfFile, options: LoadOptions = { ignoreEncryption: false }) {
  const { PDFDocument } = await import('pdf-lib')
  return PDFDocument.load(item.bytes || await item.file.arrayBuffer(), options)
}

function isEncryptedPdfError(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  const msg = err.message.toLowerCase()
  return err.name === 'EncryptedPDFError' || msg.includes('encrypted') || msg.includes('password')
}

export async function readPdfFromBytes(bytes: ArrayBuffer | Uint8Array): Promise<number> {
  const { PDFDocument } = await import('pdf-lib')
  return (await PDFDocument.load(bytes, { ignoreEncryption: false })).getPageCount()
}

export { isEncryptedPdfError }

/**
 * Detect a PDF by its magic bytes. Useful for files picked from cloud providers
 * (Google Files/Photos) that may arrive with a missing extension or generic MIME type.
 */
export function isPdfBuffer(bytes: ArrayBuffer | Uint8Array): boolean {
  const view = new Uint8Array(bytes)
  // PDF header starts with "%PDF-"
  const header = Array.from(view.slice(0, 5)).map(b => String.fromCharCode(b)).join('')
  return header === '%PDF-'
}

export async function readPdf(file: File): Promise<number> { 
  return readPdfFromBytes(await file.arrayBuffer())
}

function toBase64(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes)
  const blob = new Blob([copy.buffer])
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve((reader.result as string).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

export async function download(name: string, bytes: Uint8Array, type = 'application/pdf') {
  const content = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer

  if (Capacitor.isNativePlatform()) {
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem')
      const { FileOpener } = await import('@capawesome-team/capacitor-file-opener')
      const base64 = await toBase64(bytes)
      // Save to Documents (user-visible in the Files app) rather than the
      // app-private cache so the file can be found and reopened later.
      await Filesystem.writeFile({
        path: name,
        data: base64,
        directory: Directory.Documents,
      })
      const { uri } = await Filesystem.getUri({
        path: name,
        directory: Directory.Documents,
      })
      toast.success(`Saved: ${name}`)
      // Open the file so the user can review the result right away.
      try {
        await FileOpener.openFile({ path: uri, mimeType: type })
      } catch (openErr) {
        console.error('Native open failed:', openErr)
      }
      return
    } catch (e) {
      console.error('Native save failed:', e)
      toast.error('Unable to save file')
    }
    return
  }

  if ('showSaveFilePicker' in window) {
    try {
      const ext = name.split('.').pop() || ''
      const handle = await (window as any).showSaveFilePicker({
        suggestedName: name,
        types: [{
          description: type === 'application/pdf' ? 'PDF Document' : 'Archive',
          accept: { [type]: [`.${ext}`] },
        }],
      })
      const writable = await handle.createWritable()
      await writable.write(content)
      await writable.close()
      toast.success(`Saved: ${name}`)
      return
    } catch (err: any) {
      if (err.name === 'AbortError') return
      console.error('File System Access failed:', err)
    }
  }

  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  setTimeout(() => {
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, 100)
  toast.success(`Downloading: ${name}`)
}

export async function openFile(name: string, bytes: Uint8Array, type = 'application/pdf') {
  if (!Capacitor.isNativePlatform()) {
    const url = URL.createObjectURL(new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type }))
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return
  }

  try {
    const { Filesystem, Directory } = await import('@capacitor/filesystem')
    const { FileOpener } = await import('@capawesome-team/capacitor-file-opener')
    const base64 = await toBase64(bytes)
    await Filesystem.writeFile({
      path: name,
      data: base64,
      directory: Directory.Cache,
    })
    const { uri } = await Filesystem.getUri({
      path: name,
      directory: Directory.Cache,
    })
    await FileOpener.openFile({ path: uri, mimeType: type })
  } catch (e) {
    console.error('Open file failed:', e)
    toast.error('Unable to open file')
  }
}
