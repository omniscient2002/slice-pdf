import type { PdfFile } from '../types'
import type { LoadOptions } from 'pdf-lib'
import { Capacitor } from '@capacitor/core'
import { toast } from 'sonner'
import { mascot } from '../mascot'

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

/** Insert a sortable timestamp before the extension so repeated exports never overwrite. */
export function uniqueName(name: string): string {
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return `${name}-${stamp}`
  return `${name.slice(0, dot)}-${stamp}${name.slice(dot)}`
}

/** Ensure a name is unique within a set, appending " (2)", " (3)" as needed. */
export function dedupeName(name: string, used: Set<string>): string {
  if (!used.has(name)) {
    used.add(name)
    return name
  }
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  let i = 2
  let candidate = `${base} (${i})${ext}`
  while (used.has(candidate)) {
    i += 1
    candidate = `${base} (${i})${ext}`
  }
  used.add(candidate)
  return candidate
}

/** Build a ZIP, de-duplicating entry names so no result is silently dropped. */
export async function buildZip(entries: { name: string; bytes: Uint8Array }[]): Promise<Uint8Array> {
  const JSZip = (await import('jszip')).default
  const zip = new JSZip()
  const used = new Set<string>()
  for (const entry of entries) {
    zip.file(dedupeName(entry.name, used), entry.bytes)
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } })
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

async function shareNative(uri: string, name: string): Promise<boolean> {
  try {
    const { Share } = await import('@capacitor/share')
    await Share.share({ title: name, text: name, files: [uri] })
    return true
  } catch (e) {
    console.error('Share failed:', e)
    return false
  }
}

/**
 * Save a file on native platforms. Tries the user-visible Documents folder first,
 * then falls back to the share sheet so the user can still save or send the file
 * on devices where direct public-storage writes are restricted (e.g. Android 10).
 */
async function saveNative(name: string, bytes: Uint8Array, type: string): Promise<boolean> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  const { FileOpener } = await import('@capawesome-team/capacitor-file-opener')
  const base64 = await toBase64(bytes)

  let target = name
  try {
    await Filesystem.stat({ path: target, directory: Directory.Documents })
    // A file with this name already exists; keep both by adding a timestamp.
    target = uniqueName(name)
  } catch {
    // File does not exist yet — use the original name.
  }

  await Filesystem.writeFile({
    path: target,
    data: base64,
    directory: Directory.Documents,
    recursive: true,
  })
  const { uri } = await Filesystem.getUri({ path: target, directory: Directory.Documents })
  toast.success(`Saved to Documents: ${target}`)

  try {
    await FileOpener.openFile({ path: uri, mimeType: type })
    return true
  } catch (openErr) {
    // Some devices have no viewer for this type (ZIP is the common case).
    // Let the user choose an app or save it via the system share sheet.
    console.error('Native open failed, offering share:', openErr)
    return await shareNative(uri, target)
  }
}

async function saveNativeViaCache(name: string, bytes: Uint8Array): Promise<boolean> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  const base64 = await toBase64(bytes)
  await Filesystem.writeFile({ path: name, data: base64, directory: Directory.Cache, recursive: true })
  const { uri } = await Filesystem.getUri({ path: name, directory: Directory.Cache })
  return shareNative(uri, name)
}

/**
 * Downloads/saves a generated file. Returns true when the file was saved or
 * handed to the OS share sheet, false when every path failed.
 */
export async function download(name: string, bytes: Uint8Array, type = 'application/pdf'): Promise<boolean> {
  const content = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer

  if (Capacitor.isNativePlatform()) {
    try {
      const saved = await saveNative(name, bytes, type)
      if (saved) mascot.emit({ event: 'FILE_DOWNLOADED', context: { name } })
      else mascot.emit({ event: 'ACTION_FAILED', context: { name, step: 'save' } })
      return saved
    } catch (e) {
      console.error('Native save to Documents failed:', e)
      try {
        const shared = await saveNativeViaCache(name, bytes)
        if (shared) {
          mascot.emit({ event: 'FILE_DOWNLOADED', context: { name } })
          return true
        }
      } catch (e2) {
        console.error('Native cache/share fallback failed:', e2)
      }
      toast.error('Unable to save file on this device.')
      mascot.emit({ event: 'ACTION_FAILED', context: { name, step: 'save' } })
      return false
    }
  }

  if (typeof (window as any).showSaveFilePicker === 'function') {
    try {
      const ext = name.split('.').pop() || ''
      const handle = await (window as any).showSaveFilePicker({
        suggestedName: name,
        types: [{
          description: type === 'application/pdf' ? 'PDF Document' : 'File',
          accept: { [type]: [`.${ext}`] },
        }],
      })
      const writable = await handle.createWritable()
      await writable.write(content)
      await writable.close()
      toast.success(`Saved: ${name}`)
      mascot.emit({ event: 'FILE_DOWNLOADED', context: { name } })
      return true
    } catch (err: any) {
      if (err?.name === 'AbortError') return true
      // NotAllowedError happens when the user gesture was consumed (e.g. after
      // ZIP generation); fall through to a normal download.
      console.error('File System Access failed:', err)
    }
  }

  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  // Revoke much later: mobile Safari needs time to start consuming the blob,
  // and revoking too early causes intermittent failed downloads.
  setTimeout(() => {
    try {
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch {
      // ignore
    }
  }, 60_000)
  toast.success(`Downloading: ${name}`)
  mascot.emit({ event: 'FILE_DOWNLOADED', context: { name } })
  return true
}

export async function openFile(name: string, bytes: Uint8Array, type = 'application/pdf'): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    const url = URL.createObjectURL(new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type }))
    const win = window.open(url, '_blank')
    if (!win) {
      // Popup blocked: fall back to a download so the action still succeeds.
      URL.revokeObjectURL(url)
      return download(name, bytes, type)
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return true
  }

  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  const { FileOpener } = await import('@capawesome-team/capacitor-file-opener')
  try {
    const base64 = await toBase64(bytes)
    await Filesystem.writeFile({ path: name, data: base64, directory: Directory.Cache, recursive: true })
    const { uri } = await Filesystem.getUri({ path: name, directory: Directory.Cache })
    try {
      await FileOpener.openFile({ path: uri, mimeType: type })
      return true
    } catch (openErr) {
      console.error('Native open failed, offering share:', openErr)
      return await shareNative(uri, name)
    }
  } catch (e) {
    console.error('Open file failed:', e)
    toast.error('Unable to open file')
    return false
  }
}
