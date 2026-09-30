import type { PdfFile } from '../types'
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval'

export interface VaultEntry {
  id: string
  name: string
  size: number
  pages: number
  addedAt: number
  /** Lower-cased extracted text, used for search. */
  text: string
  /** How the file ended up here, e.g. "Compress PDF". */
  source?: string
  /**
   * True when the bytes are stored so the file can be reopened immediately.
   * Large files are recorded but not kept, to avoid filling the user's device.
   */
  hasBytes: boolean
  bytes?: Uint8Array
}

/** Files at or below this size are kept so the Vault can reopen them. */
export const VAULT_KEEP_BYTES = 4 * 1024 * 1024
/** Keep the total stored under this so a Vault never breaks a device. */
export const VAULT_MAX_TOTAL = 100 * 1024 * 1024
const KEY = 'slicepdf.vault.v1'
const SEARCH_PAGES = 20

/**
 * IndexedDB is unavailable in some contexts (and in Node during tests), so the
 * store falls back to memory. That keeps the module usable everywhere and makes
 * the search/eviction logic testable without a browser.
 */
const hasIdb = (() => {
  try {
    return typeof indexedDB !== 'undefined'
  } catch {
    return false
  }
})()

let memory: VaultEntry[] | null = null

async function readAll(): Promise<VaultEntry[]> {
  if (!hasIdb) {
    if (!memory) memory = []
    return memory
  }
  try {
    const raw = await idbGet<VaultEntry[]>(KEY)
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

async function writeAll(entries: VaultEntry[]): Promise<void> {
  if (!hasIdb) {
    memory = entries
    return
  }
  await idbSet(KEY, entries)
}

/** Drops the oldest stored bytes first so total size stays bounded. */
function evict(entries: VaultEntry[]): VaultEntry[] {
  const byDate = [...entries].sort((a, b) => b.addedAt - a.addedAt)
  const kept: VaultEntry[] = []
  let total = 0
  for (const e of byDate) {
    const size = e.hasBytes ? e.size : 0
    if (total + size > VAULT_MAX_TOTAL) {
      // Keep the record (text is what makes search useful) but drop the bytes.
      kept.push({ ...e, hasBytes: false, bytes: undefined })
      continue
    }
    total += size
    kept.push(e)
  }
  return kept
}

/**
 * Extracts text so entries are searchable. Best-effort: a scanned PDF with no
 * text layer yields nothing, which is honest rather than a failure.
 */
export async function extractText(bytes: Uint8Array, maxPages = SEARCH_PAGES): Promise<string> {
  try {
    const { getPdfJs } = await import('./pdfJs')
    const pdfjs = await getPdfJs()
    const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise
    const parts: string[] = []
    for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      parts.push(
        (content.items as any[])
          .map((it: any) => (typeof it.str === 'string' ? it.str : ''))
          .join(' ')
      )
    }
    return parts.join('\n')
  } catch {
    return ''
  }
}

export async function addToVault(
  file: PdfFile,
  opts: { source?: string; text?: string } = {}
): Promise<VaultEntry> {
  // PdfFile.bytes may be an ArrayBuffer or a Uint8Array depending on how the
  // file was added, so normalise before measuring or storing it.
  const raw = file.bytes ?? new Uint8Array(await file.file.arrayBuffer())
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw)
  const text = opts.text ?? (await extractText(bytes))
  const keep = bytes.byteLength <= VAULT_KEEP_BYTES

  const entry: VaultEntry = {
    id: crypto.randomUUID(),
    name: file.name,
    size: bytes.byteLength,
    pages: file.pages,
    addedAt: Date.now(),
    text: text.toLowerCase().slice(0, 200_000),
    source: opts.source,
    hasBytes: keep,
    bytes: keep ? new Uint8Array(bytes) : undefined
  }

  const all = await readAll()
  await writeAll(evict([entry, ...all]))
  return entry
}

export async function listVault(): Promise<VaultEntry[]> {
  const all = await readAll()
  return all.sort((a, b) => b.addedAt - a.addedAt)
}

/** Substring search over the stored text and the file name. */
export async function searchVault(query: string): Promise<VaultEntry[]> {
  const all = await listVault()
  const q = query.trim().toLowerCase()
  if (!q) return all
  return all.filter((e) => e.name.toLowerCase().includes(q) || e.text.includes(q))
}

export interface VaultMatch {
  entry: VaultEntry
  /** The matched text with surrounding context, for display. */
  snippet: string
}

/** Search that also returns a readable snippet around the match. */
export async function searchVaultWithSnippets(query: string, radius = 60): Promise<VaultMatch[]> {
  const q = query.trim().toLowerCase()
  const results = await searchVault(query)
  if (!q) return results.map((entry) => ({ entry, snippet: '' }))

  return results.map((entry) => {
    const at = entry.text.indexOf(q)
    if (at < 0) return { entry, snippet: '' }
    const from = Math.max(0, at - radius)
    const to = Math.min(entry.text.length, at + q.length + radius)
    return {
      entry,
      snippet: `${from > 0 ? '…' : ''}${entry.text.slice(from, to).trim()}${to < entry.text.length ? '…' : ''}`
    }
  })
}

export async function removeFromVault(id: string): Promise<void> {
  const all = await readAll()
  await writeAll(all.filter((e) => e.id !== id))
}

export async function clearVault(): Promise<void> {
  if (!hasIdb) {
    memory = []
    return
  }
  await idbDel(KEY)
}

/** Total bytes actually retained, for an honest "using X" indicator. */
export async function vaultUsage(): Promise<{ count: number; bytes: number }> {
  const all = await readAll()
  return {
    count: all.length,
    bytes: all.reduce((sum, e) => sum + (e.hasBytes ? e.size : 0), 0)
  }
}
