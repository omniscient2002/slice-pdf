import { test, expect } from '@playwright/test'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { createCanvas } from '@napi-rs/canvas'
import { writeFileSync, mkdirSync, readFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const TMP = join(__dirname, '..', 'test-results', 'compression-benchmark')
mkdirSync(TMP, { recursive: true })

test.setTimeout(300000)

/** A photo-like scan page: gradient band, text lines and film grain. */
function scanPage(width: number, height: number, label: string) {
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fdfdfb'
  ctx.fillRect(0, 0, width, height)
  const gradient = ctx.createLinearGradient(0, 0, width, height)
  gradient.addColorStop(0, '#3b6ea5')
  gradient.addColorStop(0.5, '#c98b5e')
  gradient.addColorStop(1, '#6a9b6a')
  ctx.fillStyle = gradient
  ctx.fillRect(width * 0.08, height * 0.12, width * 0.84, height * 0.4)
  ctx.fillStyle = '#111'
  ctx.font = `${Math.round(height * 0.018)}px sans-serif`
  for (let i = 0; i < 18; i++) {
    ctx.fillText(`${label} — scanned document line ${i + 1} lorem ipsum dolor sit amet`, width * 0.1, height * 0.6 + i * height * 0.02)
  }
  const image = ctx.getImageData(0, 0, width, height)
  const data = image.data
  for (let i = 0; i < data.length; i += 16) {
    const n = (Math.random() - 0.5) * 30
    data[i] += n
    data[i + 1] += n
    data[i + 2] += n
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

async function makeScanPdf(path: string, pages: number, kind: 'jpeg' | 'flate') {
  const pdf = await PDFDocument.create()
  for (let p = 0; p < pages; p++) {
    const canvas = scanPage(1500, 1950, `Page ${p + 1}`)
    const buffer = kind === 'jpeg' ? canvas.toBuffer('image/jpeg', 92) : canvas.toBuffer('image/png')
    const image = kind === 'jpeg' ? await pdf.embedJpg(buffer) : await pdf.embedPng(buffer)
    const page = pdf.addPage([612, 792])
    page.drawImage(image, { x: 0, y: 0, width: 612, height: 792 })
  }
  writeFileSync(path, await pdf.save())
}

async function makeTextPdf(path: string) {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < 5; i++) {
    const page = pdf.addPage([612, 792])
    page.drawText(`Digital text page ${i + 1}`, { x: 50, y: 740, size: 14, font, color: rgb(0, 0, 0) })
  }
  writeFileSync(path, await pdf.save())
}

interface Result {
  inputSize: number
  outputSize: number
  reduction: number
  pages: number
  noImprovement: boolean
}

async function compressViaUI(page: any, file: string, level: string): Promise<Result> {
  await page.goto('/compress-pdf')
  await page.evaluate(() => { (window as any).showSaveFilePicker = undefined })
  await page.locator('input[type=file]').first().setInputFiles(file)
  await page.waitForTimeout(1200)
  await page.click(`.compression-option:has-text("${level}")`)
  await page.click('button.footer-process')
  await page.waitForSelector('text=/Compression Complete!|Already Well Compressed/', { timeout: 180000 })
  const title = (await page.locator('.toolHero h2').first().textContent()) ?? ''
  const noImprovement = /Already Well Compressed/.test(title)

  const downloadPromise = page.waitForEvent('download', { timeout: 60000 })
  await page.click('button:has-text("Download")')
  const download = await downloadPromise
  const outPath = join(TMP, `out-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`)
  await download.saveAs(outPath)

  const inputSize = readFileSync(file).length
  const outputSize = readFileSync(outPath).length
  const doc = await PDFDocument.load(readFileSync(outPath))
  return {
    inputSize,
    outputSize,
    reduction: (1 - outputSize / inputSize) * 100,
    pages: doc.getPageCount(),
    noImprovement,
  }
}

test.beforeAll(async () => {
  await makeScanPdf(join(TMP, 'scan-jpeg.pdf'), 2, 'jpeg')
  await makeScanPdf(join(TMP, 'scan-flate.pdf'), 2, 'flate')
  await makeTextPdf(join(TMP, 'text.pdf'))
})

test.describe('Compression benchmark', () => {
  test('reduces embedded-JPEG scans while keeping the page count', async ({ page }) => {
    const file = join(TMP, 'scan-jpeg.pdf')
    for (const level of ['Recommended', 'Strong', 'Extreme']) {
      const r = await compressViaUI(page, file, level)
      // eslint-disable-next-line no-console
      console.log(`[benchmark] scan-jpeg ${level}: ${(r.inputSize / 1024).toFixed(0)}KB -> ${(r.outputSize / 1024).toFixed(0)}KB (${r.reduction.toFixed(1)}%)`)
      expect(r.pages).toBe(2)
      expect(r.noImprovement).toBe(false)
      expect(r.reduction).toBeGreaterThan(20)
    }
  })

  test('reduces Flate/image-only scans via rasterisation fallback', async ({ page }) => {
    const file = join(TMP, 'scan-flate.pdf')
    for (const level of ['Recommended', 'Strong', 'Extreme']) {
      const r = await compressViaUI(page, file, level)
      // eslint-disable-next-line no-console
      console.log(`[benchmark] scan-flate ${level}: ${(r.inputSize / 1024).toFixed(0)}KB -> ${(r.outputSize / 1024).toFixed(0)}KB (${r.reduction.toFixed(1)}%)`)
      expect(r.pages).toBe(2)
      expect(r.noImprovement).toBe(false)
      expect(r.reduction).toBeGreaterThan(50)
    }
  })

  test('does not falsely claim compression for a text-only PDF', async ({ page }) => {
    const file = join(TMP, 'text.pdf')
    for (const level of ['Lossless', 'Recommended', 'Strong', 'Extreme']) {
      const r = await compressViaUI(page, file, level)
      // eslint-disable-next-line no-console
      console.log(`[benchmark] text ${level}: ${(r.inputSize / 1024).toFixed(1)}KB -> ${(r.outputSize / 1024).toFixed(1)}KB (${r.reduction.toFixed(1)}%)`)
      expect(r.pages).toBe(5)
      expect(r.noImprovement).toBe(true)
      expect(r.outputSize).toBe(r.inputSize)
    }
  })
})
