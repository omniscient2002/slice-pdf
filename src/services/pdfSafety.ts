import type { PdfFile } from '../types'

export type Severity = 'info' | 'caution' | 'danger'

export interface SafetyFinding {
  id: string
  severity: Severity
  title: string
  detail: string
}

export interface FontInfo {
  name: string
  embedded: boolean
}

export interface SafetyReport {
  fileName: string
  sizeBytes: number
  pageCount: number
  encrypted: boolean
  /** False for a pure scan: pages are images with no selectable text. */
  hasTextLayer: boolean
  wordCount: number
  author: string
  producer: string
  creator: string
  title: string
  fonts: FontInfo[]
  externalUrls: string[]
  findings: SafetyFinding[]
  /** Short human summary shown at the top of the report. */
  verdict: string
  risk: 'clean' | 'caution' | 'danger'
}

// pdf-lib's standard 14 fonts are not embedded in any file, which is normal
// and not a licensing problem.
const STANDARD_14 =
  /^(Helvetica|Courier|Times|Symbol|ZapfDingbats)(-Bold|-Oblique|-BoldOblique)?$/

function baseName(name: string): string {
  return name.replace(/^[A-Z]{6}\+/, '').trim()
}

/**
 * Inspects a PDF and reports anything worth knowing before opening or
 * forwarding it.
 *
 * This deliberately analyses the raw object graph rather than trusting the
 * visible page content, because the dangerous things in a PDF (embedded
 * JavaScript, launch actions, auto-open remote URLs) live in the catalog and
 * annotation dictionaries where a person reading the page would never see them.
 *
 * Everything here runs locally. Nothing about the file is sent anywhere.
 */
export async function inspectPdf(file: PdfFile): Promise<SafetyReport> {
  const findings: SafetyFinding[] = []
  const externalUrls = new Set<string>()
  const scripts: string[] = []
  const launches: string[] = []
  const embeddedFiles: string[] = []
  const fonts = new Map<string, boolean>()

  const lib = await import('pdf-lib')
  const { PDFName, PDFArray, PDFString, PDFDict, PDFRef } = lib

  let pageCount = 0
  let encrypted = false
  let doc: any = null
  let loadError: string | null = null

  try {
    const bytes = file.bytes ?? (await file.file.arrayBuffer())
    doc = await lib.PDFDocument.load(bytes as ArrayBuffer, {
      ignoreEncryption: true,
      updateMetadata: false
    })
    pageCount = doc.getPageCount()
    encrypted = typeof doc.isEncrypted === 'function' ? doc.isEncrypted() : false
  } catch (err: any) {
    loadError = err?.message || 'The file could not be read.'
  }

  // Guard against hostile files: circular refs and deep nesting are both real.
  const seen = new Set<string>()
  const MAX_DEPTH = 24

  const resolve = (obj: any): any => {
    if (obj instanceof PDFRef) {
      const key = `${obj.objectNumber} ${obj.generationNumber}`
      if (seen.has(key)) return null
      seen.add(key)
      return doc.context.lookup(obj)
    }
    return obj
  }

  /** Walks an object graph collecting the risky constructs. */
  const walk = (raw: any, depth: number, label: string) => {
    if (depth > MAX_DEPTH) return
    const obj = resolve(raw)
    if (!obj || typeof obj !== 'object') return

    if (obj instanceof PDFString) {
      const s = obj.decodeText()
      if (/^https?:\/\//i.test(s)) externalUrls.add(s)
      if (label === 'js') scripts.push(s.slice(0, 80))
      return
    }

    if (Array.isArray(obj) || (lib.PDFArray && obj instanceof PDFArray)) {
      const arr = Array.isArray(obj) ? obj : obj.asArray()
      for (const child of arr) walk(child, depth + 1, label)
      return
    }

    const dict = obj as any
    if (typeof dict.keys !== 'function') return
    let keys: string[] = []
    try {
      // PDFName.asString() returns the name WITH a leading slash ("/Names"),
      // so normalise it or every lookup below silently misses.
      keys = dict.keys().map((k: any) => k.asString().replace(/^\//, ''))
    } catch {
      return
    }

    for (const key of keys) {
      let value: any
      try {
        value = dict.get(PDFName.of(key))
      } catch {
        continue
      }

      switch (key) {
        case 'JS':
          scripts.push('embedded JavaScript')
          break
        case 'JavaScript':
          scripts.push('a document-level JavaScript name tree')
          break
        case 'URI':
          if (value instanceof PDFString) externalUrls.add(value.decodeText())
          break
        case 'Launch':
          launches.push('a launch action that can start an external application')
          break
        case 'EmbeddedFiles':
          embeddedFiles.push('an embedded file attachment')
          break
        case 'XFA':
          // XFA forms can carry script that runs on open in some viewers.
          scripts.push('an XFA form (can contain scripts)')
          break
        // The action TYPE is a value of /S, not a key: /S /Launch, /S /JavaScript.
        // Without this the most common attack vector is invisible.
        case 'S':
          if (value instanceof PDFName) {
            const action = value.asString().replace(/^\//, '')
            if (action === 'Launch') {
              launches.push('a launch action that can start an external application')
            } else if (action === 'JavaScript') {
              scripts.push('embedded JavaScript')
            }
          }
          break;
        case 'OpenAction':
        case 'AA':
          walk(value, depth + 1, 'js')
          break
        // Descend into the containers that actually hold the dangerous things.
        // Without these the catalog's name tree (/Names/JavaScript,
        // /Names/EmbeddedFiles) and every annotation's /A action are invisible,
        // which is where almost all real attack payloads live.
        case 'Names':
        case 'A':
        case 'Annots':
        case 'Font':
          walk(value, depth + 1, 'js')
          break
        default:
          break
      }
    }
  }

  if (doc) {
    try {
      const root = doc.context.lookup(doc.context.trailerInfo.Root)
      walk(root, 0, 'root')
      for (const page of doc.getPages()) {
        try {
          // Fonts are collected explicitly: the font map is keyed by arbitrary
          // resource names (/F1, /F2...), which a generic walk cannot follow
          // without descending into every unknown subtree in the document.
          try {
            const res = doc.context.lookup(page.node.dict.get(PDFName.of('Resources')))
            const fontDict = res?.get ? doc.context.lookup(res.get(PDFName.of('Font'))) : null
            if (fontDict && typeof fontDict.keys === 'function') {
              for (const k of fontDict.keys()) {
                const f = doc.context.lookup(fontDict.get(k))
                if (!f || typeof f.get !== 'function') continue
                const bf = f.get(PDFName.of('BaseFont'))
                if (!(bf instanceof PDFName)) continue
                const name = baseName(bf.decodeText())
                if (STANDARD_14.test(name)) { fonts.set(name, true); continue }
                const fd = doc.context.lookup(f.get(PDFName.of('FontDescriptor')))
                const hasFile = Boolean(
                  fd && typeof fd.get === 'function' && (
                    fd.get(PDFName.of('FontFile')) ||
                    fd.get(PDFName.of('FontFile2')) ||
                    fd.get(PDFName.of('FontFile3'))
                  )
                )
                fonts.set(name, hasFile)
              }
            }
          } catch { /* unreadable font dictionary */ }
          // `node.dict` is a getter in pdf-lib 1.17, not a method.
          const dict = page.node.dict
          walk(dict.get(PDFName.of('Annots')), 1, 'annot')
          walk(dict.get(PDFName.of('AA')), 1, 'js')
          walk(dict.get(PDFName.of('OpenAction')), 1, 'js')
        } catch {
          /* a single unreadable page must not abort the report */
        }
      }
    } catch (err: any) {
      loadError = loadError || err?.message || 'Part of the file could not be inspected.'
    }
  }

  // Text layer: a pure scan has pages but no selectable words.
  let wordCount = 0
  try {
    const pdfjs = await import('../services/pdfJs')
    const getPdfJs = (pdfjs as any).getPdfJs
    if (typeof getPdfJs === 'function') {
      const pdfjsLib = await getPdfJs()
      const task = pdfjsLib.getDocument({
        data: file.bytes ? (file.bytes as Uint8Array).slice() : (await file.file.arrayBuffer())
      })
      const loaded = await task.promise
      const maxPages = Math.min(loaded.numPages, 15)
      for (let i = 1; i <= maxPages; i++) {
        const page = await loaded.getPage(i)
        const content = await page.getTextContent()
        wordCount += (content.items as any[]).filter(
          (it: any) => typeof it.str === 'string' && it.str.trim().length > 0
        ).length
      }
    }
  } catch {
    // Text extraction is best-effort; a failure must not fail the report.
  }

  const meta = (() => {
    const fallback = { author: '', producer: '', creator: '', title: '' }
    if (!doc) return fallback
    try {
      const m = doc.getTitle?.() ?? fallback.title
      return {
        title: typeof m === 'string' ? m : '',
        author: doc.getAuthor?.() ?? '',
        producer: doc.getProducer?.() ?? '',
        creator: doc.getCreator?.() ?? ''
      }
    } catch {
      return fallback
    }
  })()

  // ── Findings ────────────────────────────────────────────────────────────
  if (loadError) {
    findings.push({
      id: 'unreadable', severity: 'caution', title: 'The file could not be fully read',
      detail: loadError
    })
  }
  if (encrypted) {
    findings.push({
      id: 'encrypted', severity: 'info', title: 'This file is password protected',
      detail: 'You will need the password to open it. Nothing inside was inspected.'
    })
  }
  if (scripts.length) {
    findings.push({
      id: 'scripts', severity: 'danger',
      title: 'Contains active content (JavaScript)',
      detail: `Found ${scripts.length} script ${scripts.length === 1 ? 'reference' : 'references'} (${[...new Set(scripts)].slice(0, 3).join('; ')}). PDF JavaScript can run actions on open. Only open this if you fully trust the sender.`
    })
  }
  if (launches.length) {
    findings.push({
      id: 'launch', severity: 'danger', title: 'Can launch an external application',
      detail: 'This file asks the viewer to run another program. That is a classic way to deliver malware, and is never necessary in an ordinary document.'
    })
  }
  if (externalUrls.size) {
    const list = [...externalUrls].slice(0, 4).join(', ')
    findings.push({
      id: 'external', severity: 'caution', title: 'Contacts the internet when opened',
      detail: `This file references ${externalUrls.size} external address${externalUrls.size === 1 ? '' : 'es'} (${list}${externalUrls.size > 4 ? ', …' : ''}). Opening it can reveal your IP address and the fact you have the file.`
    })
  }
  if (embeddedFiles.length) {
    findings.push({
      id: 'attachments', severity: 'caution', title: 'Has files attached',
      detail: 'A PDF with attachments can carry another file inside it. Only save attachments you were expecting.'
    })
  }
  if (pageCount > 0 && wordCount === 0) {
    findings.push({
      id: 'scan', severity: 'info', title: 'This is a scan, not selectable text',
      detail: 'The pages are images. Nothing can be searched or selected, and it may be large because of the images.'
    })
  }
  const nonEmbedded = [...fonts.entries()].filter(([, embedded]) => !embedded).map(([n]) => n)
  if (nonEmbedded.length) {
    findings.push({
      id: 'fonts', severity: 'caution', title: 'Uses fonts that are not embedded',
      detail: `${nonEmbedded.join(', ')} ${nonEmbedded.length === 1 ? 'is' : 'are'} referenced but not embedded in the file, so it may render differently — or fail — on another computer.`
    })
  }
  const identity = [meta.author, meta.creator, meta.producer].filter(Boolean).join(', ')
  if (identity) {
    findings.push({
      id: 'metadata', severity: 'info', title: 'Document properties are filled in',
      detail: `It was produced by ${identity}${meta.author ? ` and lists "${meta.author}" as the author` : ''}. Useful to know, but it also tells the recipient more than you may intend.`
    })
  }

  const danger = findings.some((f) => f.severity === 'danger')
  const caution = findings.some((f) => f.severity === 'caution')
  const risk = danger ? 'danger' : caution ? 'caution' : 'clean'
  const verdict = danger
    ? 'Treat with care — this file can act on your computer.'
    : caution
      ? 'Open with normal care.'
      : 'Nothing suspicious found.'

  return {
    fileName: file.name,
    sizeBytes: file.size,
    pageCount,
    encrypted,
    hasTextLayer: wordCount > 0,
    wordCount,
    author: meta.author,
    producer: meta.producer,
    creator: meta.creator,
    title: meta.title,
    fonts: [...fonts.entries()].map(([name, embedded]) => ({ name, embedded })),
    externalUrls: [...externalUrls],
    findings: findings.sort(
      (a, b) => ({ danger: 0, caution: 1, info: 2 }[a.severity] - { danger: 0, caution: 1, info: 2 }[b.severity])
    ),
    verdict,
    risk
  }
}
