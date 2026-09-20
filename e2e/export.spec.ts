import { test, expect } from '@playwright/test'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import { writeFileSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const TMP = join(__dirname, '..', 'test-results', 'export')
mkdirSync(TMP, { recursive: true })

test.setTimeout(120000)

async function makePdf(path: string, pages: number) {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < pages; i++) {
    const page = pdf.addPage([595, 842])
    page.drawText(`Export test page ${i + 1}`, { x: 50, y: 800, size: 14, font, color: rgb(0, 0, 0) })
  }
  writeFileSync(path, await pdf.save())
}

test.beforeAll(async () => {
  await makePdf(join(TMP, 'a.pdf'), 2)
  await makePdf(join(TMP, 'b.pdf'), 2)
  await makePdf(join(TMP, 'four.pdf'), 4)
})

async function forceBlobDownload(page: any) {
  await page.evaluate(() => { (window as any).showSaveFilePicker = undefined })
}

test.describe('Export & download', () => {
  test('merge exports a single PDF via the browser download path', async ({ page }) => {
    await page.goto('/merge-pdf')
    await forceBlobDownload(page)
    await page.locator('input[type=file]').first().setInputFiles([join(TMP, 'a.pdf'), join(TMP, 'b.pdf')])
    await page.waitForTimeout(1200)
    await page.click('button.footer-process')
    await expect(page.getByText('Merge Complete!')).toBeVisible({ timeout: 60000 })

    const downloadPromise = page.waitForEvent('download', { timeout: 30000 })
    await page.click('button:has-text("Download PDF")')
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.pdf$/)
  })

  test('split exports a ZIP when there are multiple results', async ({ page }) => {
    await page.goto('/split-pdf')
    await forceBlobDownload(page)
    await page.locator('input[type=file]').first().setInputFiles(join(TMP, 'four.pdf'))
    await page.waitForTimeout(1500)

    await page.fill('.auto input', '2')
    await page.click('.editor-quick-split')
    await page.click('button.footer-process')
    await expect(page.getByText('Split Complete!')).toBeVisible({ timeout: 60000 })

    const downloadPromise = page.waitForEvent('download', { timeout: 30000 })
    await page.click('button:has-text("Download ZIP")')
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.zip$/)
  })
})
