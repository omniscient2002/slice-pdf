import { test, expect } from '@playwright/test'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import { writeFileSync, readFileSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import zlib from 'zlib'
import crypto from 'crypto'

const __dirname = dirname(fileURLToPath(import.meta.url))
const TMP = join(__dirname, '..', 'test-results', 'critical-desktop')
mkdirSync(TMP, { recursive: true })

test.setTimeout(180000)

function crc32(buf: Buffer) {
  const table: number[] = []
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
function pngChunk(type: string, data: Buffer) {
  const t = Buffer.from(type, 'ascii')
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0)
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0)
  return Buffer.concat([len, t, data, crc])
}
function noisePng(w: number, h: number) {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  const rand = crypto.randomBytes(w * 3 * h)
  let idx = 0
  for (let y = 0; y < h; y++) {
    raw[idx++] = 0
    for (let x = 0; x < w; x++) {
      raw[idx++] = rand[(y * w + x) * 3]
      raw[idx++] = rand[(y * w + x) * 3 + 1]
      raw[idx++] = rand[(y * w + x) * 3 + 2]
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

async function createSamplePdf() {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < 2; i++) {
    const page = pdf.addPage()
    page.drawText(`Sample page ${i + 1}`, { x: 50, y: 700, size: 20, font, color: rgb(0, 0, 0) })
  }
  const bytes = await pdf.save()
  writeFileSync(join(TMP, 'sample.pdf'), bytes)
}

async function createScannedPdf() {
  const pdf = await PDFDocument.create()
  const png = await pdf.embedPng(noisePng(1200, 900))
  const page = pdf.addPage([600, 450])
  page.drawImage(png, { x: 0, y: 0, width: 600, height: 450 })
  const bytes = await pdf.save()
  writeFileSync(join(TMP, 'scanned.pdf'), bytes)
}

test.beforeAll(async () => {
  await createSamplePdf()
  await createScannedPdf()
})

async function uploadInto(page: any, toolId: string, filePath: string) {
  await page.goto('/')
  await page.locator(`[data-tool-id="${toolId}"]`).first().waitFor({ timeout: 30000 })
  await page.click(`[data-tool-id="${toolId}"]`)
  await page.locator('.upload-row .upload').first().waitFor({ timeout: 30000 })
  await page.locator('input[type=file]').first().setInputFiles(filePath)
  await page.waitForTimeout(1500)
}

test.describe('Critical desktop-broken operations', () => {
  test('metadata tile spans 4 columns on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await page.waitForTimeout(600)
    const box = await page.locator('[data-tool-id="meta"]').boundingBox()
    expect(box).not.toBeNull()
    expect(box!.width).toBeGreaterThan(300)
  })

  test('repair works end-to-end on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await uploadInto(page, 'repair', join(TMP, 'sample.pdf'))
    await page.click('button.footer-process')
    await expect(page.getByText('Repair Complete!')).toBeVisible({ timeout: 30000 })
    await expect(page.getByRole('button', { name: 'Download' })).toBeVisible()
  })

  test('metadata works end-to-end on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await uploadInto(page, 'meta', join(TMP, 'sample.pdf'))
    await page.fill('input[name="title"]', 'My New Title')
    await page.click('button.footer-process')
    await expect(page.getByText('Metadata Updated!')).toBeVisible({ timeout: 30000 })
  })

  test('batch scan falls back to image upload without a camera on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await page.locator('[data-tool-id="batchScan"]').first().click()
    await page.waitForTimeout(1200)
    // Should stay on the tool (not redirect to dashboard) and offer upload
    await expect(page).toHaveURL(/\/batch-scan-pdf/)
    const uploadBtn = page.locator('.batch-camera-btn-upload')
    await expect(uploadBtn).toBeVisible({ timeout: 10000 })
    // Upload two images, stage, and reach the compression review stage
    await page.locator('input[type=file][accept="image/*"]').setInputFiles([
      join(__dirname, '..', 'public', 'icon-192.png'),
      join(__dirname, '..', 'public', 'icon-512.png')
    ])
    await page.waitForTimeout(1200)
    await page.click('.batch-camera-btn-stage')
    await page.waitForTimeout(400)
    await page.click('.batch-camera-btn-done')
    await expect(page.getByText('Target Compression')).toBeVisible({ timeout: 10000 })
  })
})

test.describe('Compression', () => {
  test('compresses a scanned PDF and produces a valid smaller output', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const input = readFileSync(join(TMP, 'scanned.pdf'))
    await page.goto('/#/compress')
    await page.evaluate(() => { (window as any).showSaveFilePicker = undefined })
    await page.locator('.upload-row .upload').first().waitFor({ timeout: 30000 })
    await page.locator('input[type=file]').first().setInputFiles(join(TMP, 'scanned.pdf'))
    await page.waitForTimeout(1500)
    await page.click('.compression-option:has-text("Strong")')

    const downloadPromise = page.waitForEvent('download', { timeout: 60000 })
    await page.click('button.footer-process')
    await expect(page.getByText('Compression Complete!')).toBeVisible({ timeout: 60000 })
    await page.click('button:has-text("Download")')
    const download = await downloadPromise
    const outPath = join(TMP, 'scanned-compressed.pdf')
    await download.saveAs(outPath)

    const output = readFileSync(outPath)
    expect(output.length).toBeLessThan(input.length)
    const doc = await PDFDocument.load(output)
    expect(doc.getPageCount()).toBe(1)
  })

  test('does not falsely claim compression for an already-small text PDF', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/#/compress')
    await page.evaluate(() => { (window as any).showSaveFilePicker = undefined })
    await page.locator('.upload-row .upload').first().waitFor({ timeout: 30000 })
    await page.locator('input[type=file]').first().setInputFiles(join(TMP, 'sample.pdf'))
    await page.waitForTimeout(1500)
    await page.click('.compression-option:has-text("Strong")')
    await page.click('button.footer-process')
    await expect(page.getByText('Already Well Compressed')).toBeVisible({ timeout: 60000 })
  })
})

test.describe('Deep links & refresh', () => {
  test('loading a deep link opens the correct tool', async ({ page }) => {
    await page.goto('/#/repair')
    await expect(page.getByRole('heading', { name: 'Repair PDF', exact: true })).toBeVisible({ timeout: 30000 })
    await page.goto('/#/compress')
    await expect(page.getByRole('heading', { name: 'Compress PDF', exact: true })).toBeVisible({ timeout: 30000 })
  })

  test('browser refresh on a tool keeps the tool open', async ({ page }) => {
    await page.goto('/#/merge')
    await expect(page.getByRole('heading', { name: 'Merge PDF', exact: true })).toBeVisible({ timeout: 30000 })
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Merge PDF', exact: true })).toBeVisible({ timeout: 30000 })
  })
})
