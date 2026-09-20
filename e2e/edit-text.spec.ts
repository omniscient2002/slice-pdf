import { test, expect } from '@playwright/test'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import { writeFileSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const TMP = join(__dirname, '..', 'test-results', 'edit-text')
mkdirSync(TMP, { recursive: true })

test.beforeAll(async () => {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const page = pdf.addPage([595, 842])
  page.drawText('Edit fixture page', { x: 50, y: 800, size: 14, font, color: rgb(0, 0, 0) })
  writeFileSync(join(TMP, 'sample.pdf'), await pdf.save())
})

test.setTimeout(120000)

test('Add Text keeps the field open, accepts input, and creates an annotation', async ({ page }) => {
  await page.goto('/edit-pdf')
  await page.locator('input[type=file]').first().setInputFiles(join(TMP, 'sample.pdf'))
  await page.locator('.edit-overlay').waitFor({ timeout: 30000 })

  // Enter text mode and click the page.
  await page.getByRole('button', { name: /Add Text/ }).click()
  await page.locator('.edit-overlay').click({ position: { x: 120, y: 140 } })

  // The field must remain open after the click (this was the bug).
  const input = page.locator('.edit-overlay input[type="text"]')
  await expect(input).toBeVisible({ timeout: 5000 })
  await input.fill('Hello Slice')
  await input.press('Enter')

  // The annotation is committed and rendered.
  await expect(page.locator('.edit-overlay')).toContainText('Hello Slice', { timeout: 5000 })
  await expect(page.locator('.annotation-list')).toContainText('text (Pg 1)')
  // And the field is closed.
  await expect(page.locator('.edit-overlay input[type="text"]')).toHaveCount(0)
})

test('Escape cancels the text field without creating an annotation', async ({ page }) => {
  await page.goto('/edit-pdf')
  await page.locator('input[type=file]').first().setInputFiles(join(TMP, 'sample.pdf'))
  await page.locator('.edit-overlay').waitFor({ timeout: 30000 })

  await page.getByRole('button', { name: /Add Text/ }).click()
  await page.locator('.edit-overlay').click({ position: { x: 120, y: 140 } })
  const input = page.locator('.edit-overlay input[type="text"]')
  await expect(input).toBeVisible({ timeout: 5000 })
  await input.fill('discard me')
  await input.press('Escape')

  await expect(page.locator('.edit-overlay input[type="text"]')).toHaveCount(0)
  await expect(page.locator('.annotation-list')).not.toContainText('text (Pg 1)')
})
