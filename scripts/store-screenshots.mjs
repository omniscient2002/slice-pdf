import { chromium } from '@playwright/test'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { writeFileSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT = join(__dirname, '..', 'playstore', 'screenshots', 'phone')
mkdirSync(OUT, { recursive: true })

// Phone viewport matching a Pixel-style device. deviceScaleFactor 3 gives crisp
// 1290x2796-ish output that Play Console accepts for phone screenshots.
const VIEWPORT = { width: 430, height: 932 }
const SCALE = 3

async function makeSamplePdf(path: string) {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < 3; i++) {
    const page = pdf.addPage([595, 842])
    page.drawText(`Slice — Sample document`, { x: 50, y: 790, size: 22, font })
    page.drawText(`Page ${i + 1}`, { x: 50, y: 750, size: 16, font })
    page.drawText('This is a placeholder page used to generate', { x: 50, y: 700, size: 12, font })
    page.drawText('store listing screenshots.', { x: 50, y: 684, size: 12, font })
  }
  const bytes = await pdf.save()
  writeFileSync(path, bytes)
}

const SAMPLE = join(__dirname, '..', 'test-results', 'screenshots-sample.pdf')

async function shot(page, name) {
  await page.screenshot({ path: join(OUT, name), animations: 'disabled' })
  console.log('  ✓', name)
}

async function uploadInto(page, toolId, filePath) {
  await page.goto('/')
  await page.locator(`[data-tool-id="${toolId}"]`).first().waitFor({ timeout: 30000 })
  await page.click(`[data-tool-id="${toolId}"]`)
  await page.locator('.upload-row .upload, .upload').first().waitFor({ timeout: 30000 })
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('.upload-row .upload, .upload').first().click()
  ])
  await chooser.setFiles(filePath)
  await page.waitForTimeout(1500)
}

async function main() {
  await makeSamplePdf(SAMPLE)
  const browser = await chromium.launch()
  const ctx = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: SCALE,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
  })
  const page = await ctx.newPage()

  // 1. Dashboard / home
  await page.goto('/')
  await page.waitForTimeout(1200)
  await shot(page, '1-dashboard.png')

  // 2. Split
  await uploadInto(page, 'split', SAMPLE)
  await page.waitForTimeout(800)
  await shot(page, '2-split.png')

  // 3. Organize
  await uploadInto(page, 'organize', SAMPLE)
  await page.waitForTimeout(800)
  await shot(page, '3-organize.png')

  // 4. Compress
  await uploadInto(page, 'compress', SAMPLE)
  await page.waitForTimeout(800)
  await shot(page, '4-compress.png')

  // 5. Crop
  await uploadInto(page, 'crop', SAMPLE)
  await page.waitForTimeout(1000)
  await shot(page, '5-crop.png')

  // 6. Sign & Forms
  await uploadInto(page, 'forms', SAMPLE)
  await page.waitForTimeout(800)
  await shot(page, '6-sign.png')

  // 7. Protect
  await uploadInto(page, 'security', SAMPLE)
  await page.waitForTimeout(800)
  await shot(page, '7-protect.png')

  // 8. About / founder
  await page.goto('/#/founder')
  await page.waitForTimeout(1000)
  await shot(page, '8-about.png')

  await browser.close()
  console.log('\nDone. Screenshots in', OUT)
}

main().catch((e) => { console.error(e); process.exit(1) })
