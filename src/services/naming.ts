import { dedupeName } from './fileHelpers'
import type { FlowItem } from './flowTypes'

/**
 * Turning a rule into filenames.
 *
 * A flow that renames 40 files needs to answer two questions: what is each one
 * called, and what happens when two rules produce the same name. The second is
 * the one that quietly destroys work — two `invoice.pdf` outputs means the
 * second overwrites the first on download, and the user only finds out when a
 * page is missing. So dedupe is not a nicety here, it is correctness.
 */

/** Everything a template can interpolate. */
export interface NameContext {
  /** The item's current filename, extension and all. */
  name: string
  /** 1-based position of the item within the batch at this stage. */
  index: number
  /** How many items the stage is producing. */
  total: number
  /** Page count of the document being named. */
  pages: number
  /** Size in bytes. */
  size: number
  /** Base name of the file this item originally came from. */
  origin: string
  /** How many splits deep the item is. 0 for as-uploaded. */
  depth: number
  /** Injectable so tests are not at the mercy of the clock. */
  date?: Date
}

/** `report.pdf` → `report` */
export function baseName(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(0, dot) : name
}

/** `report.pdf` → `pdf` (no dot). `.gitignore` → `gitignore`. */
export function extName(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1) : ''
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0')
}

function ymd(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`
}

function hms(date: Date): string {
  return `${pad(date.getHours(), 2)}${pad(date.getMinutes(), 2)}${pad(date.getSeconds(), 2)}`
}

/**
 * Characters that break a download, a zip entry, or an Android SAF write.
 *
 * `\ / : * ? " < > |` are illegal on Windows or inside a zip entry, and control
 * characters are illegal everywhere. `-` and `_` are deliberately kept: half the
 * names a user cares about look like `Q1-2024 summary`, and stripping the dash
 * to protect against nothing would be a poor trade. A leading `.` is stripped
 * too, since that is a hidden file rather than a document.
 */
const ILLEGAL = /[\\/:*?"<>|\u0000-\u001f]/g

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(ILLEGAL, '-')
    .replace(/\s+/g, ' ')
    .replace(/^\.+/, '')
    .trim()
  // A name that was *only* punctuation collapses to nothing; keep something.
  if (!cleaned || cleaned === '.' || cleaned === '..') return 'document'
  return cleaned
}


/**
 * Expand a name template.
 *
 * Supported: `{name}` `{ext}` `{origin}` `{index}` `{n}` `{total}` `{pages}`
 * `{size}` `{sizekb}` `{depth}` `{date}` `{time}` `{datetime}`. The numeric
 * tokens accept a width — `{index:3}` gives `007` — because zero padding is
 * what makes a lexicographic file listing sort in reading order.
 *
 * An unknown token is left exactly as written. A literal `{` in a filename is
 * legal, so mangling it would be worse than passing it through; the UI offers
 * the token list, and `validateTemplate` reports typos before the run starts.
 */
export function expandTemplate(template: string, ctx: NameContext): string {
  const date = ctx.date ?? new Date()
  return template.replace(/\{(\w+)(?::(\d+))?\}/g, (whole, token: string, width?: string) => {
    const w = width ? Number(width) : undefined
    switch (token) {
      case 'name': return baseName(ctx.name)
      case 'ext': return extName(ctx.name)
      case 'origin': return ctx.origin
      case 'index': return w ? pad(ctx.index, w) : String(ctx.index)
      case 'n': return w ? pad(ctx.index, w) : String(ctx.index)
      case 'total': return w ? pad(ctx.total, w) : String(ctx.total)
      case 'pages': return w ? pad(ctx.pages, w) : String(ctx.pages)
      case 'size': return String(ctx.size)
      case 'sizekb': return w ? pad(Math.round(ctx.size / 1024), w) : String(Math.round(ctx.size / 1024))
      case 'depth': return String(ctx.depth)
      case 'date': return ymd(date)
      case 'time': return hms(date)
      case 'datetime': return `${ymd(date).replace(/-/g, '')}-${hms(date)}`
      default: return whole
    }
  })
}

/** Tokens the UI should advertise. */
export const NAME_TOKENS: { token: string; label: string }[] = [
  { token: '{name}', label: 'current name' },
  { token: '{origin}', label: 'original file' },
  { token: '{index}', label: 'position' },
  { token: '{index:3}', label: 'position, padded' },
  { token: '{pages}', label: 'page count' },
  { token: '{sizekb}', label: 'size in KB' },
  { token: '{date}', label: "today's date" },
  { token: '{time}', label: 'current time' },
  { token: '{ext}', label: 'extension' },
]

/**
 * Report template tokens that do not exist, so a typo surfaces before a run
 * rather than producing `report-{idx}.pdf` for forty files.
 */
export function validateTemplate(template: string): string[] {
  const known = new Set(NAME_TOKENS.map((t) => t.token.slice(1, -1).split(':')[0]))
  return [...template.matchAll(/\{(\w+)(?::\d+)?\}/g)]
    .map((m) => m[1])
    .filter((token) => !known.has(token))
}

/**
 * Give every item a distinct filename, in a stable order.
 *
 * Order matters: the first item to claim `invoice.pdf` keeps it, and the second
 * becomes `invoice (2).pdf`. Running the same batch in the same order therefore
 * always produces the same names, which is what makes a re-run comparable to
 * the original.
 */
export function planNames(desired: string[]): string[] {
  const used = new Set<string>()
  return desired.map((name) => dedupeName(sanitizeFileName(name), used))
}

/**
 * Make sure no two items in a stage's output share a filename.
 *
 * Only the Rename step *asks* for names, but every step produces them — and
 * three files all called `scan_meta.pdf` is what the user actually sees at the
 * end of a run. Offering three identically-named downloads means two of them get
 * overwritten somewhere downstream. Numbering them here costs nothing and makes
 * the guarantee unconditional, exactly as it is for Rename.
 *
 * Returns new items rather than mutating, and flags the ones it had to change so
 * the run view can say why a name is not what the previous step produced. The
 * return type widens because the function may *add* a warning that the input
 * items did not have.
 */
export function dedupeItemNames<T extends { name: string }>(
  items: T[]
): (T & { warnings?: string[] })[] {
  if (items.length < 2) return items as (T & { warnings?: string[] })[]
  const planned = planNames(items.map((i) => i.name))
  let changed = false
  const out = items.map((item, index) => {
    if (planned[index] === item.name) return item
    changed = true
    const existing = (item as { warnings?: string[] }).warnings
    return {
      ...item,
      name: planned[index],
      warnings: [
        ...(existing ?? []),
        `Renamed to ${planned[index]} — another file in this step already had that name.`,
      ],
    }
  })
  return changed ? out : (items as (T & { warnings?: string[] })[])
}

/** Build the rename context for one item in a batch. */
export function contextFor(
  item: FlowItem,
  index: number,
  total: number,
  origins: Map<string, string>,
  date?: Date
): NameContext {
  return {
    name: item.name,
    index,
    total,
    pages: item.pages,
    size: item.bytes.byteLength,
    origin: origins.get(item.originId) ?? baseName(item.name),
    depth: item.depth,
    date,
  }
}

/**
 * Map of originId → the base filename the batch started with.
 *
 * Read from `originName` rather than `name`: by the time a rename or a split
 * has run, `name` is already the derived one, and `{origin}` would expand to
 * whatever the previous step happened to call it.
 */
export function originNames(items: FlowItem[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const item of items) {
    if (!map.has(item.originId)) map.set(item.originId, baseName(item.originName || item.name))
  }
  return map
}
