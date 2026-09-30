import { test, expect } from '@playwright/test'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { writeFileSync, mkdirSync } from 'fs'
import { waitForStableLayout } from './support'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const TMP = join(__dirname, '..', 'test-results', 'footer-overlap')
mkdirSync(TMP, { recursive: true })

const TOOLS = ['split', 'merge', 'compress', 'organize', 'crop', 'meta', 'repair', 'security']
const WIDTHS = [320, 390, 768, 1024, 1440]

test.setTimeout(180000)

test.beforeAll(async () => {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < 3; i++) {
    const page = pdf.addPage([595, 842])
    page.drawText(`Footer overlap fixture page ${i + 1}`, { x: 50, y: 800, size: 14, font, color: rgb(0, 0, 0) })
  }
  writeFileSync(join(TMP, 'sample.pdf'), await pdf.save())
})

test('footer never covers the last interactive control', async ({ page }) => {
  for (const tool of TOOLS) {
    await page.goto('/')
    await page.locator(`[data-tool-id="${tool}"]`).first().click()
    await page.locator('.upload-row .upload').first().waitFor({ timeout: 30000 })
    await page.locator('input[type=file]').first().setInputFiles(join(TMP, 'sample.pdf'))
    await page.waitForTimeout(900)

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 })
      await waitForStableLayout(page)
      // The footer is fixed, so content naturally passes behind it as you
      // scroll — that is not a defect. What must never happen is the LAST
      // control being unreachable, so scroll to the bottom (where the layout
      // reserves --tool-footer-height) before measuring.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await waitForStableLayout(page)
      const overlap = await page.evaluate(() => {
        const footer = document.querySelector('footer.toolFooter') as HTMLElement | null
        if (!footer) return { worst: 0, culprit: 'no footer' }
        const f = footer.getBoundingClientRect()
        const controls = Array.from(
          document.querySelectorAll<HTMLElement>('.workspace button, .workspace input, .workspace select, .workspace a')
        )
        let worst = 0
        let culprit = ''
        for (const c of controls) {
          const r = c.getBoundingClientRect()
          // Only consider controls currently inside the viewport.
          if (r.bottom < 0 || r.top > window.innerHeight) continue
          // Real 2D intersection — a control beside the footer is not covered.
          const overlapX = Math.min(r.right, f.right) - Math.max(r.left, f.left)
          const overlapY = Math.min(r.bottom, f.bottom) - Math.max(r.top, f.top)
          if (overlapX > 0 && overlapY > 0) {
            const amount = Math.min(overlapX, overlapY)
            if (amount > worst) {
              worst = amount
              // Name the control so a failure is actionable instead of a bare number.
              culprit = `${c.tagName}.${String(c.className).slice(0, 40)} "${(c.textContent || '').trim().slice(0, 24)}" ` +
                `top=${Math.round(r.top)} bottom=${Math.round(r.bottom)} ` +
                `footerTop=${Math.round(f.top)}`
            }
          }
        }
        return { worst: Math.round(worst), culprit }
      })
      expect(overlap.worst, `${tool} footer overlap at ${width}px: ${overlap.culprit || 'none'}`).toBeLessThanOrEqual(2)
    }
  }
})
