import type { PdfFile, ProcessedOutput } from '../types'
import type { FlowItem, ResolvedParams, RunHooks, StageConfig } from './flowTypes'
import { loadBytes, nextItemId, pdfFileFromItem } from './flowTypes'
import {
  arityOf, bool, defaultParams, num, parsePageOrder, parseRangeGroups, parseRanges,
  resolveParams, str,
} from './flowGraph'
import { baseName, contextFor, extName, expandTemplate, originNames, planNames } from './naming'

/**
 * Every service the executor calls, behind one interface.
 *
 * The indirection is not for mocking's sake. `compressPdf` spawns a Web Worker,
 * and a Web Worker does not exist under Node — so an engine wired straight to
 * the services cannot be exercised by a test at all, which for a component whose
 * entire job is composing others is an unacceptable position. Going through a
 * single object also gives the worker pool one seam to grow from, instead of a
 * second parallel wiring later.
 */
export interface FlowServices {
  compress(
    file: PdfFile,
    level: string,
    progress: (p: number) => void,
    signal?: AbortSignal
  ): Promise<ProcessedOutput[]>
  repair(file: PdfFile, progress: (p: number) => void, signal?: AbortSignal): Promise<ProcessedOutput[]>
  unlock(file: PdfFile, password: string): Promise<ProcessedOutput>
  protect(file: PdfFile, password: string, perms: Record<string, boolean>): Promise<ProcessedOutput>
  split(
    file: PdfFile,
    points: number[],
    progress: (p: number) => void,
    signal?: AbortSignal,
    options?: { lastPage?: number }
  ): Promise<ProcessedOutput[]>
  merge(files: PdfFile[], normalizeToA4: boolean, progress: (p: number) => void, signal?: AbortSignal): Promise<ProcessedOutput>
  organize(
    file: PdfFile,
    order: { index: number; rotation: number }[],
    progress: (p: number) => void,
    signal?: AbortSignal
  ): Promise<ProcessedOutput>
  crop(
    file: PdfFile,
    marginsByPage: Record<number, CropOptionsLite>,
    progress: (p: number) => void,
    signal?: AbortSignal
  ): Promise<ProcessedOutput[]>
  watermark(file: PdfFile, text: string, options: WatermarkLite): Promise<ProcessedOutput>
  pageNumbers(file: PdfFile): Promise<ProcessedOutput>
  sign(file: PdfFile, dataUrl: string, pageIndex: number, x: number, y: number): Promise<ProcessedOutput>
  typedSignature(text: string): Promise<string>
  flatten(file: PdfFile): Promise<ProcessedOutput>
  readMetadata(file: PdfFile): Promise<MetadataLite>
  writeMetadata(
    file: PdfFile,
    meta: MetadataLite,
    progress: (p: number) => void,
    signal?: AbortSignal
  ): Promise<ProcessedOutput[]>
  convert(file: PdfFile, target: string, progress: (p: number) => void, signal?: AbortSignal): Promise<ProcessedOutput[]>
  zip(entries: { name: string; bytes: Uint8Array }[]): Promise<Uint8Array>
  pageCount(bytes: Uint8Array): Promise<number>
}

interface CropOptionsLite {
  topPercent: number
  bottomPercent: number
  leftPercent: number
  rightPercent: number
}

interface WatermarkLite {
  size?: number
  opacity?: number
  position?: 'diagonal' | 'center'
}

interface MetadataLite {
  title: string
  author: string
  subject: string
  keywords: string
  creator: string
  producer: string
}

/** The real services, wired lazily and cached. */
let serviceCache: FlowServices | null = null

export async function realServices(): Promise<FlowServices> {
  if (serviceCache) return serviceCache
  const [core, compression, crop, security, format, forms, meta, repair, convert, helpers, sig] =
    await Promise.all([
      import('./pdfCore'),
      import('./pdfCompression'),
      import('./pdfCrop'),
      import('./pdfSecurity'),
      import('./pdfFormat'),
      import('./pdfForms'),
      import('./pdfMeta'),
      import('./pdfRepair'),
      import('./pdfConvert'),
      import('./fileHelpers'),
      import('./signatureText'),
    ])

  serviceCache = {
    compress: (file, level, progress, signal) => compression.compressPdf(file, level as never, progress, signal),
    repair: (file, progress, signal) => repair.repairPdf(file, progress, signal),
    unlock: (file, password) => security.unlockPdf(file, password),
    protect: (file, password, perms) => security.protectPdf(file, password, perms),
    split: (file, points, progress, signal, options) => core.splitPdf(file, points, progress, signal, options),
    merge: (files, normalizeToA4, progress, signal) => core.mergePdfs(files, { normalizeToA4 }, progress, signal),
    organize: (file, order, progress, signal) => core.organizePdf(file, order, progress, signal),
    crop: (file, marginsByPage, progress, signal) => crop.cropPdf(file, marginsByPage, progress, signal),
    watermark: (file, text, options) => format.addWatermark(file, text, options),
    pageNumbers: (file) => format.addPageNumbers(file),
    sign: (file, dataUrl, pageIndex, x, y) => forms.signPdf(file, dataUrl, pageIndex, x, y),
    typedSignature: (text) => sig.typedSignatureDataUrl(text),
    flatten: (file) => forms.flattenForm(file),
    readMetadata: (file) => meta.getPdfMetadata(file),
    writeMetadata: (file, metaIn, progress, signal) => meta.setPdfMetadata(file, metaIn, progress, signal),
    convert: (file, target, progress, signal) => convert.convertDocument(file, target as never, progress, signal),
    zip: (entries) => helpers.buildZip(entries),
    pageCount: async (bytes) => {
      try {
        return await helpers.readPdfFromBytes(bytes)
      } catch {
        return 0
      }
    },
  }
  return serviceCache
}

export interface OpCtx {
  onProgress?: (p: number) => void
  signal?: AbortSignal
  hooks?: RunHooks
  services?: FlowServices
  /** Injectable clock, so a rename test does not depend on the wall clock. */
  now?: () => Date
}

function servicesFor(ctx: OpCtx): Promise<FlowServices> {
  return ctx.services ? Promise.resolve(ctx.services) : realServices()
}

/** Thrown when a run is cancelled. Never a user-facing failure. */
export class FlowAborted extends Error {
  constructor() {
    super('Aborted')
    this.name = 'FlowAborted'
  }
}

export function isAborted(err: unknown): boolean {
  return err instanceof FlowAborted || (err as { name?: string } | null)?.name === 'FlowAborted'
}

function checkAborted(ctx: OpCtx): void {
  if (ctx.signal?.aborted) throw new FlowAborted()
}

/* ── Item plumbing ───────────────────────────────────────────────────── */

/** Rehydrate an item and hand it to a service in the shape it expects. */
async function asPdfFile(item: FlowItem, ctx: OpCtx): Promise<PdfFile> {
  const bytes = await loadBytes(item, ctx.hooks)
  return pdfFileFromItem(item, bytes)
}

/**
 * Turn a service result back into flow items, reading the real page count.
 *
 * The count comes from the output bytes rather than the parent item's, because
 * split and organize both change it — and every later stage that indexes pages
 * would cut in the wrong place if it trusted the old number.
 */
async function adopt(
  outputs: ProcessedOutput[],
  parent: FlowItem,
  ctx: OpCtx,
  depthDelta = 0,
  /** Direct inputs of this step. Overridden by a fan-in like Merge. */
  directParents?: string[],
  /** True when this step's output is an encrypted PDF. Only Protect. */
  encryptedResult = false
): Promise<FlowItem[]> {
  const services = await servicesFor(ctx)
  const parents = directParents ?? [parent.id]
  const items: FlowItem[] = []
  for (const out of outputs) {
    const type = out.type ?? parent.type ?? 'application/pdf'
    const pages = type === 'application/pdf' ? Math.max(1, await services.pageCount(out.bytes)) : 1

    // A stage that could not actually do its job has to say so. Carrying the
    // service's own note is what stops the summary claiming forty compressed
    // files when twenty of them came back byte-identical.
    const notes = [...(parent.warnings ?? []), ...(out.warnings ?? [])]
    if (out.noImprovement) {
      notes.push('Already as small as this step could make it — kept the original bytes.')
    }

    items.push({
      id: nextItemId(parent.id),
      originId: parent.originId,
      originName: parent.originName || baseName(parent.name),
      parentIds: parents,
      ancestors: Array.from(new Set([...(parent.ancestors ?? []), ...parents])),
      depth: parent.depth + depthDelta,
      name: out.name,
      bytes: out.bytes,
      pages,
      type,
      // Only Protect produces an encrypted document. Everything else that can
      // run here read an unencrypted file, so its output is not encrypted —
      // and saying otherwise would make the next stage refuse to touch it.
      encrypted: encryptedResult,
      flags: { ...parent.flags },
      ...(notes.length ? { warnings: notes } : {}),
    })
  }
  return items
}

/* ── Decision helpers, pure so they can be tested on their own ───────── */

const clamp45 = (v: number) => Math.min(45, Math.max(0, v))

/**
 * Translate organize's settings into the 0-based page order the service takes.
 *
 * `organizePdf` drops out-of-range entries silently, so a 1-based mistake here
 * would quietly lose a page with no error anywhere. Everything is therefore
 * clamped against the real page count before it is handed over.
 */
export function pageOrderFor(pages: number, params: ResolvedParams): { index: number; rotation: number }[] {
  const action = str(params.action, 'rotate')

  if (action === 'order') {
    return parsePageOrder(str(params.order), pages).map((page) => ({ index: page - 1, rotation: 0 }))
  }
  if (action === 'keep-ranges') {
    return parseRanges(str(params.ranges), pages).map((page) => ({ index: page - 1, rotation: 0 }))
  }
  if (action === 'reverse') {
    return Array.from({ length: pages }, (_, i) => ({ index: pages - 1 - i, rotation: 0 }))
  }
  if (action === 'keep-even' || action === 'keep-odd') {
    const wantEven = action === 'keep-even'
    const out: { index: number; rotation: number }[] = []
    for (let page = 1; page <= pages; page += 1) {
      if ((page % 2 === 0) === wantEven) out.push({ index: page - 1, rotation: 0 })
    }
    return out
  }
  return Array.from({ length: pages }, (_, i) => ({ index: i, rotation: num(params.degrees, 90) }))
}

/** The crop box for every page, from either one margin or four sides. */
export function cropFor(pages: number, params: ResolvedParams): Record<number, CropOptionsLite> {
  const uniform = clamp45(num(params.marginPercent, 5)) / 100
  const perSide = bool(params.perSide, false)
  const pick = (key: string) => (perSide ? clamp45(num(params[key], uniform * 100)) / 100 : uniform)

  const byPage: Record<number, CropOptionsLite> = {}
  for (let page = 1; page <= pages; page += 1) {
    byPage[page] = {
      topPercent: pick('top'),
      bottomPercent: pick('bottom'),
      leftPercent: pick('left'),
      rightPercent: pick('right'),
    }
  }
  return byPage
}

/**
 * What a split should produce for one document.
 *
 * Two shapes, because they need different primitives. Cutting a document can
 * only divide it at boundaries — `splitPdf` cannot remove pages from the middle
 * — so "only pages 1-2, 11 and 13, as three files" has to be built by copying
 * those pages out, not by cutting. Faking it with cut points swept pages 3-10
 * into a file the user had not asked for.
 */
export type SplitPlan =
  /** Copy each group of pages into its own document. */
  | { kind: 'extract'; groups: number[][] }
  /** Divide the document at boundaries. Every page lands in exactly one file. */
  | { kind: 'cut'; points: number[]; lastPage: number }

/**
 * Turn a split's settings into a plan.
 *
 * `ranges` keeps *only* the pages named, so "1-3, 4-8, 9" in a 20-page document
 * gives three files totalling nine pages. `cut-at` divides the *whole*
 * document, so "3, 8, 12" gives four files covering all of it. These look
 * similar and are not, which is why they are separate entries rather than one
 * option that has to mean something different in each context.
 */
export function splitPlanFor(pages: number, params: ResolvedParams): SplitPlan {
  const mode = str(params.mode, 'every-page')

  if (mode === 'ranges') {
    // Each comma-separated chunk is one output file, and the boundary between
    // chunks is honoured even where two chunks touch — "1-3, 4-8, 9" is three
    // files, not one nine-page file. Merging adjacent chunks would collapse
    // sections the user had deliberately written out as separate lines.
    const groups = parseRangeGroups(str(params.ranges), pages)
      .filter((g) => g.length > 0)
      .map((g) => Array.from(new Set(g)).sort((a, b) => a - b))
    return { kind: 'extract', groups }
  }

  let boundaries: number[]

  if (mode === 'cut-at') {
    // Every number is a page to cut *after*. A chunk's last page is the cut.
    const cuts = parseRangeGroups(str(params.ranges), pages).map((g) => g[g.length - 1])
    boundaries = [0]
    for (const cut of cuts) {
      if (cut > 0 && cut < pages && cut !== boundaries[boundaries.length - 1]) boundaries.push(cut)
    }
    boundaries.push(pages)
  } else {
    const step = mode === 'every-n' ? Math.max(1, Math.round(num(params.n, 2))) : 1
    boundaries = [0]
    for (let cut = step; cut < pages; cut += step) boundaries.push(cut)
    boundaries.push(pages)
  }

  // The cut points are the *internal* boundaries: the first (0) and the last
  // (the page count) are the edges of the document, not cuts inside it.
  const points = boundaries.slice(1, -1).filter((p) => p > 0 && p < pages)
  return { kind: 'cut', points, lastPage: pages }
}

/**
 * Sort the batch.
 *
 * Order only matters if a Merge follows — it decides the page order of the
 * merged document — so this is a batch op even though it touches no bytes.
 */
export function sortItems(items: FlowItem[], params: ResolvedParams): FlowItem[] {
  const by = str(params.by, 'name')
  const dir = str(params.direction, 'asc') === 'desc' ? -1 : 1

  const key = (i: FlowItem): string | number => {
    switch (by) {
      case 'pages': return i.pages
      case 'size': return i.bytes.byteLength
      case 'depth': return i.depth
      case 'origin': return i.originId
      default: return baseName(i.name).toLowerCase()
    }
  }

  return [...items].sort((a, b) => {
    const ka = key(a)
    const kb = key(b)
    if (ka === kb) return a.id < b.id ? -1 : 1
    return (ka < kb ? -1 : 1) * dir
  })
}

/**
 * Decide which items continue and which drop out.
 *
 * A `filter` stage returns a subset, not a rewrite: filtered-out items leave the
 * flow here and no later stage ever sees them, which is the only safe reading
 * of "keep only the ones under 500KB".
 */
export function filterItems(items: FlowItem[], params: ResolvedParams): FlowItem[] {
  const rule = str(params.rule, 'all')
  if (rule === 'all') return items
  const raw = str(params.value).trim()

  return items.filter((item) => {
    switch (rule) {
      case 'pages-max': return item.pages <= num(raw, Number.POSITIVE_INFINITY)
      case 'pages-min': return item.pages >= num(raw, 0)
      case 'size-max': return item.bytes.byteLength <= num(raw, 0) * 1024
      case 'name-contains': return item.name.toLowerCase().includes(raw.toLowerCase())
      case 'name-matches': {
        try {
          return new RegExp(raw, 'i').test(item.name)
        } catch {
          // An invalid pattern keeps everything rather than silently keeping
          // nothing: dropping forty files over one stray bracket is worse.
          return true
        }
      }
      // The inspector's per-file checkbox is stored as a flag rather than a
      // param, because "keep this one?" is a decision about the item, not a
      // setting of the stage.
      case 'manual': return bool(item.flags.manualKeep, bool(params.keep, true))
      default: return true
    }
  })
}

/**
 * Compression levels, weakest first. A target size walks up this ladder until
 * one fits, so "get it under 500KB" is a decision the user makes rather than a
 * heuristic they have to reverse-engineer.
 */
const LEVEL_LADDER = ['lossless', 'recommended', 'strong', 'extreme'] as const

export async function compressItem(
  item: FlowItem,
  params: ResolvedParams,
  ctx: OpCtx
): Promise<FlowItem[]> {
  const services = await servicesFor(ctx)
  const file = await asPdfFile(item, ctx)
  const progress = ctx.onProgress ?? (() => {})
  const level = str(params.level, 'recommended')
  const targetKb = Math.max(0, num(params.targetKb, 0))

  let best = await services.compress(file, level, progress, ctx.signal)
  let bestSize = Math.min(...best.map((o) => o.bytes.byteLength))

  if (targetKb > 0) {
    const target = targetKb * 1024
    if (bestSize > target) {
      for (const stronger of LEVEL_LADDER) {
        if (stronger === level) continue
        // Never go gentler than the user picked; only escalate.
        if (LEVEL_LADDER.indexOf(stronger) < LEVEL_LADDER.indexOf(level as never)) continue
        const attempt = await services.compress(file, stronger, progress, ctx.signal)
        const size = Math.min(...attempt.map((o) => o.bytes.byteLength))
        if (size < bestSize) {
          best = attempt
          bestSize = size
        }
        if (bestSize <= target) break
      }
    }
  }

  const out = await adopt(best, item, ctx)
  return out.map((i) => ({ ...i, flags: { ...i.flags, compressed: true } }))
}

/* ── Per-item operations ─────────────────────────────────────────────── */

async function runEach(
  stage: StageConfig,
  item: FlowItem,
  params: ResolvedParams,
  ctx: OpCtx
): Promise<FlowItem[]> {
  const services = await servicesFor(ctx)
  const file = await asPdfFile(item, ctx)
  const progress = ctx.onProgress ?? (() => {})
  const { signal } = ctx

  switch (stage.op) {
    case 'repair':
      return adopt(await services.repair(file, progress, signal), item, ctx)

    case 'unlock': {
      const password = str(params.password)
      if (!password) throw new Error('Enter the password for this file.')
      return adopt([await services.unlock(file, password)], item, ctx)
    }

    case 'compress':
      return compressItem(item, params, ctx)

    case 'organize': {
      const order = pageOrderFor(item.pages, params)
      if (order.length === 0) throw new Error('That would leave the document with no pages.')
      return adopt([await services.organize(file, order, progress, signal)], item, ctx)
    }

    case 'crop': {
      const out = await services.crop(file, cropFor(item.pages, params), progress, signal)
      if (out.length === 0) throw new Error('Nothing to crop.')
      return adopt(out, item, ctx)
    }

    case 'stamps': {
      if (str(params.mode, 'watermark') === 'numbers') {
        return adopt([await services.pageNumbers(file)], item, ctx)
      }
      const text = str(params.text).trim()
      if (!text) throw new Error('Enter the watermark text for this file.')
      return adopt(
        [await services.watermark(file, text, {
          size: num(params.size, 0) || undefined,
          opacity: num(params.opacity, 0.5),
          position: str(params.position, 'diagonal') === 'center' ? 'center' : 'diagonal',
        })],
        item,
        ctx
      )
    }

    case 'sign': {
      const label = str(params.signatureText).trim()
      if (!label) throw new Error('Enter the signature for this file.')
      const dataUrl = await services.typedSignature(label)
      return adopt(
        [await services.sign(file, dataUrl, Math.max(0, num(params.page, 1) - 1), num(params.x, 0.5), num(params.y, 0.8))],
        item,
        ctx
      )
    }

    case 'forms':
      return adopt([await services.flatten(file)], item, ctx)

    case 'metadata': {
      const current = bool(params.clear, false)
        ? EMPTY_METADATA
        : { ...(await services.readMetadata(file)) }
      if (!bool(params.clear, false)) {
        if (typeof params.title === 'string') current.title = params.title
        if (typeof params.author === 'string') current.author = params.author
      }
      return adopt(await services.writeMetadata(file, current, progress, signal), item, ctx)
    }

    case 'convert': {
      const out = await services.convert(file, str(params.target, 'pdf_to_word'), progress, signal)
      if (out.length === 0) throw new Error('The conversion produced nothing.')
      return adopt(out, item, ctx)
    }

    case 'protect': {
      const password = str(params.password)
      if (!password) throw new Error('Enter a password for this file.')
      return adopt(
        [await services.protect(file, password, {
          allowPrinting: bool(params.allowPrinting, true),
          allowCopying: bool(params.allowCopying, true),
        })],
        item,
        ctx,
        0,
        undefined,
        true
      )
    }

    default:
      throw new Error(`${getLabel(stage.op)} cannot run unattended in a flow.`)
  }
}

const EMPTY_METADATA: MetadataLite = {
  title: '', author: '', subject: '', keywords: '', creator: '', producer: '',
}

function getLabel(op: string): string {
  return op.charAt(0).toUpperCase() + op.slice(1)
}

/* ── Fan-out and batch operations ────────────────────────────────────── */

async function runSplit(
  stage: StageConfig,
  items: FlowItem[],
  ctx: OpCtx
): Promise<FlowItem[]> {
  const services = await servicesFor(ctx)
  const out: FlowItem[] = []

  for (const [index, item] of items.entries()) {
    checkAborted(ctx)
    const params = resolveParams(stage, item.id)
    const plan = splitPlanFor(item.pages, params)
    const localProgress = (p: number) => ctx.onProgress?.((index + p) / items.length)

    /* Keeping only some pages: copy each group out on its own. */
    if (plan.kind === 'extract') {
      if (plan.groups.length === 0) {
        out.push(keepWhole(item, 'Nothing to split here — those page ranges named no real page.'))
        continue
      }
      const file = await asPdfFile(item, ctx)
      for (const [groupIndex, group] of plan.groups.entries()) {
        checkAborted(ctx)
        const order = group.map((page) => ({ index: page - 1, rotation: 0 }))
        const part = await services.organize(
          file,
          order,
          (p) => localProgress((groupIndex + p) / plan.groups.length),
          ctx.signal
        )
        out.push({
          ...(await adopt([part], item, ctx, 1))[0],
          name: `${baseName(item.name)}_pages_${group[0]}-${group[group.length - 1]}.pdf`,
        })
      }
      continue
    }

    /* Dividing the whole document: cut it at the boundaries. */
    if (plan.points.length === 0) {
      out.push(keepWhole(item, 'Nothing to split here — that would leave one file, not several.'))
      continue
    }

    const file = await asPdfFile(item, ctx)
    const parts = await services.split(file, plan.points, localProgress, ctx.signal, { lastPage: plan.lastPage })
    out.push(...(await adopt(parts, item, ctx, 1)))
  }
  return out
}

/**
 * Pass a file through untouched, saying why.
 *
 * Losing a document to a split is far worse than handing back the original, so
 * an inapplicable split never drops the file and never fails the batch — it
 * explains itself and passes it on.
 */
function keepWhole(item: FlowItem, reason: string): FlowItem {
  return { ...item, warnings: [...(item.warnings ?? []), reason] }
}

async function runMerge(items: FlowItem[], params: ResolvedParams, ctx: OpCtx): Promise<FlowItem[]> {
  const services = await servicesFor(ctx)
  const files = await Promise.all(items.map((i) => asPdfFile(i, ctx)))
  const result = await services.merge(
    files,
    bool(params.normalizeToA4, false),
    ctx.onProgress ?? (() => {}),
    ctx.signal
  )
  const first = items[0]
  const parents = items.map((i) => i.id)
  const name = items.length === 1 ? first.name : `${baseName(first.name)}_merged.pdf`
  // Merge is a fan-in, so the result's direct parents are every file it consumed
  // — and the name is the one chosen here, not whatever the service returned.
  const [merged] = await adopt([result], { ...first, ancestors: parents }, ctx, 0, parents)
  return [{ ...merged, name, originId: first.originId }]
}

async function runExport(items: FlowItem[], ctx: OpCtx): Promise<FlowItem[]> {
  const services = await servicesFor(ctx)
  const entries: { name: string; bytes: Uint8Array }[] = []
  for (const item of items) entries.push({ name: item.name, bytes: await loadBytes(item, ctx.hooks) })

  const zip = await services.zip(entries)
  const parents = items.map((i) => i.id)
  const [archived] = await adopt(
    [{ id: 'zip', name: 'flow-export.zip', bytes: zip, type: 'application/zip' }],
    { ...items[0], ancestors: parents },
    ctx,
    0,
    parents
  )
  return [archived]
}

/**
 * Name every item, deduplicating the batch.
 *
 * This runs over the whole set rather than item by item precisely because
 * dedupe is a property of the batch: `report.pdf` twice has to become
 * `report.pdf` and `report (2).pdf`, which is only knowable once every name is
 * decided. A hand-typed name for one file wins over the rule for that file.
 */
async function runRename(items: FlowItem[], stage: StageConfig, ctx: OpCtx): Promise<FlowItem[]> {
  const mode = str(stage.defaults.mode, 'template')
  if (mode === 'keep') return items

  const origins = originNames(items)
  const now = ctx.now?.() ?? new Date()
  const total = items.length
  const extPolicy = str(stage.defaults.ext, 'keep')

  const withExt = (stem: string, item: FlowItem): string => {
    const wanted = extPolicy === 'none' ? '' : extPolicy === 'pdf' ? 'pdf' : extName(item.name)
    return wanted ? `${stem}.${wanted}` : stem
  }

  const desired = items.map((item, i) => {
    // The inspector's name field is a stem, not a filename — the same way the
    // template is — so a typed name and a rule name behave identically.
    const manual = stage.overrides[item.id]?.template
    if (typeof manual === 'string' && manual.trim()) return withExt(manual.trim(), item)

    if (mode === 'manual') throw new Error(`Give a name for ${item.name} before running.`)

    const template = str(stage.defaults.template, '{origin}_{index:3}')
    return withExt(expandTemplate(template, contextFor(item, i + 1, total, origins, now)), item)
  })

  const planned = planNames(desired)
  return items.map((item, i) => ({ ...item, name: planned[i] }))
}

/* ── Stage dispatch ──────────────────────────────────────────────────── */

/**
 * Run one stage over the whole batch.
 *
 * Which settings apply to which item is decided here and nowhere else: every
 * per-item path calls `resolveParams(stage, item.id)` first, so "open each file
 * and decide for itself" is a property of the engine rather than something each
 * operation has to remember to implement.
 */
export async function executeStage(
  stage: StageConfig,
  items: FlowItem[],
  ctx: OpCtx = {}
): Promise<FlowItem[]> {
  if (items.length === 0) return []
  checkAborted(ctx)

  const arity = arityOf(stage.op)

  // Rename and export need the whole set even though their work is per-file,
  // because dedupe and zipping are properties of the batch.
  if (stage.op === 'rename') return runRename(items, stage, ctx)
  if (stage.op === 'export') return runExport(items, ctx)

  if (arity === 'all') {
    if (stage.op === 'merge') return runMerge(items, resolveParams(stage, null), ctx)
    if (stage.op === 'sort') return sortItems(items, resolveParams(stage, null))
    throw new Error(`${getLabel(stage.op)} cannot run over a whole batch.`)
  }

  if (arity === 'filter') return filterItems(items, resolveParams(stage, null))
  if (arity === 'spread') return runSplit(stage, items, ctx)

  const out: FlowItem[] = []
  for (const item of items) {
    checkAborted(ctx)
    out.push(...(await runEach(stage, item, resolveParams(stage, item.id), ctx)))
  }
  return out
}

/**
 * Run a stage over one item.
 *
 * The inspector uses this for "try it on this file", and it lets a test make a
 * single decision in isolation without setting up a batch.
 */
export async function executeOne(
  stage: StageConfig,
  item: FlowItem,
  ctx: OpCtx = {}
): Promise<FlowItem[]> {
  checkAborted(ctx)

  if (stage.op === 'rename' || stage.op === 'export' || arityOf(stage.op) !== 'each') {
    return executeStage(stage, [item], ctx)
  }
  return runEach(stage, item, resolveParams(stage, item.id), ctx)
}

/** A stage with every default filled in, ready to run. */
export function stageFor(op: StageConfig['op'], params: Record<string, unknown> = {}): StageConfig {
  return { op, defaults: { ...defaultParams(op), ...params }, overrides: {} }
}
