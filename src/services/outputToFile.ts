import type { PdfFile, ProcessedOutput } from '../types'
import { isEncryptedPdfError, loadPdfDocument } from './fileHelpers'

/**
 * Turns a `ProcessedOutput` back into a `PdfFile` so a result can be fed into
 * another tool.
 *
 * This adapter did not exist before: every tool operated on the file the user
 * opened, so results could never be carried forward. It is also the primitive a
 * future flow engine needs to chain operations.
 *
 * `PdfFile.pages` is a cache populated when a file is first added, and it goes
 * stale the moment the bytes change. Every operation that rewrites a document
 * (compress, repair, merge, split) produces a different page count, so the page
 * count is re-read from the real bytes here rather than copied from the source.
 * Crop, split and OCR all index pages by this number, so a stale value silently
 * produces wrong output.
 */
export async function outputToPdfFile(output: ProcessedOutput): Promise<PdfFile> {
  const bytes = output.bytes
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer

  const type = output.type ?? 'application/pdf'
  const file = new File([buffer], output.name, { type })

  let pages = 1
  let encrypted = false
  if (type === 'application/pdf') {
    try {
      const doc = await loadPdfDocument({ file, name: output.name, pages: 1, size: bytes.byteLength, status: 'ready' } as PdfFile)
      pages = doc.getPageCount()
    } catch (err) {
      // Reading failed. Fall back to a single page rather than failing: the
      // user can still open it, and any tool that needs the real count will
      // re-read and surface its own error.
      //
      // But do record *why* it failed, because "this file is encrypted" is the
      // one answer that changes what the UI should offer. Carrying a locked PDF
      // into another tool as though it were open made the Protect screen
      // describe it as unlocked, and hid that it needed a password at all.
      encrypted = isEncryptedPdfError(err)
      pages = 1
    }
  }

  return {
    id: output.id,
    file,
    name: output.name,
    pages,
    size: bytes.byteLength,
    status: 'ready',
    bytes,
    ...(encrypted ? { encrypted: true } : {})
  }
}

/**
 * Follow-on tools worth offering after a result, keyed by the tool that produced
 * it. Deliberately short and genuinely useful rather than "all 27 tools" — a
 * wall of options is how users fail to find anything.
 */
export const CONTINUE_SUGGESTIONS: Record<string, { tool: string; label: string }[]> = {
  merge: [
    { tool: 'split', label: 'Split it' },
    { tool: 'compress', label: 'Compress it' },
    { tool: 'security', label: 'Protect it' }
  ],
  split: [
    { tool: 'compress', label: 'Compress the parts' },
    { tool: 'organize', label: 'Reorder pages' },
    { tool: 'stamps', label: 'Add page numbers' }
  ],
  compress: [
    { tool: 'stamps', label: 'Add a watermark' },
    { tool: 'security', label: 'Protect it' },
    { tool: 'edit', label: 'Edit it' }
  ],
  convert: [
    { tool: 'compress', label: 'Compress it' },
    { tool: 'stamps', label: 'Add page numbers' },
    { tool: 'security', label: 'Protect it' }
  ],
  organize: [
    { tool: 'split', label: 'Split it' },
    { tool: 'compress', label: 'Compress it' }
  ],
  crop: [
    { tool: 'compress', label: 'Compress it' },
    { tool: 'stamps', label: 'Add page numbers' }
  ],
  security: [
    { tool: 'merge', label: 'Merge with another file' }
  ],
  forms: [
    { tool: 'security', label: 'Protect it' },
    { tool: 'compress', label: 'Compress it' }
  ],
  stamps: [
    { tool: 'compress', label: 'Compress it' },
    { tool: 'security', label: 'Protect it' }
  ],
  scan: [
    { tool: 'compress', label: 'Compress it' },
    { tool: 'split', label: 'Split it' }
  ],
  edit: [
    { tool: 'compress', label: 'Compress it' },
    { tool: 'stamps', label: 'Add a watermark' }
  ],
  repair: [
    { tool: 'compress', label: 'Compress it' },
    { tool: 'security', label: 'Protect it' }
  ],
  meta: [
    { tool: 'compress', label: 'Compress it' },
    { tool: 'security', label: 'Protect it' }
  ]
}
