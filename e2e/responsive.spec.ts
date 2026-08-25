import { test } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const widths = [320, 360, 390, 412, 480, 691]
const __dirname = dirname(fileURLToPath(import.meta.url))
const samplePdfPath = join(__dirname, 'sample.pdf')

test.setTimeout(60000)

async function createSamplePdf() {
  const pdf = await PDFDocument.create()
  for (let i = 0; i < 2; i++) {
    const page = pdf.addPage()
    page.drawText(`Sample page ${i + 1}`, { x: 50, y: 700, size: 20 })
  }
  const bytes = await pdf.save()
  writeFileSync(samplePdfPath, bytes)
}

test.beforeAll(async () => {
  await createSamplePdf()
})

async function uploadFile(page: any, toolId: string) {
  await page.goto('/')
  await page.locator(`[data-tool-id="${toolId}"]`).first().waitFor({ timeout: 30000 })
  await page.click(`[data-tool-id="${toolId}"]`)
  await page.locator('.upload-row .upload').first().waitFor({ timeout: 30000 })
  const [fileChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.click('.upload-row .upload')
  ])
  await fileChooser.setFiles(samplePdfPath)
  await page.waitForTimeout(1200)
}

async function screenshotAtWidths(page: any, name: string, setup?: (p: any) => Promise<void>) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 })
    if (setup) await setup(page)
    await page.evaluate(() => window.scrollTo(0, 0))
    const overflow = await page.evaluate(() => {
      const el = document.documentElement
      return el.scrollWidth - el.clientWidth
    })
    if (overflow > 1) {
      throw new Error(`Horizontal overflow detected for ${name} at ${width}px (${overflow}px)`)
    }
    await page.screenshot({ path: `test-results/responsive-${name}-${width}.png`, fullPage: false })
  }
}

test.describe.serial('Responsive mobile layout', () => {
  test('dashboard', async ({ page }) => {
    await page.goto('/')
    await screenshotAtWidths(page, 'dashboard')
  })

  test('merge empty upload', async ({ page }) => {
    await page.goto('/')
    await page.locator('[data-tool-id="merge"]').first().waitFor({ timeout: 30000 })
    await page.click('[data-tool-id="merge"]')
    await page.locator('.upload-row .upload').first().waitFor({ timeout: 30000 })
    await screenshotAtWidths(page, 'merge-empty')
  })

  test('split', async ({ page }) => {
    await uploadFile(page, 'split')
    await screenshotAtWidths(page, 'split', async (p) => {
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    })
  })

  test('merge', async ({ page }) => {
    await uploadFile(page, 'merge')
    await screenshotAtWidths(page, 'merge', async (p) => {
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    })
  })

  test('compress', async ({ page }) => {
    await uploadFile(page, 'compress')
    await screenshotAtWidths(page, 'compress', async (p) => {
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    })
  })

  test('convert', async ({ page }) => {
    await uploadFile(page, 'convert')
    await screenshotAtWidths(page, 'convert', async (p) => {
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    })
  })

  test('organize', async ({ page }) => {
    await uploadFile(page, 'organize')
    await screenshotAtWidths(page, 'organize', async (p) => {
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    })
  })

  test('metadata', async ({ page }) => {
    await uploadFile(page, 'meta')
    await screenshotAtWidths(page, 'meta', async (p) => {
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    })
  })

  test('protect', async ({ page }) => {
    await uploadFile(page, 'security')
    await screenshotAtWidths(page, 'protect', async (p) => {
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    })
  })

  test('crop', async ({ page }) => {
    await uploadFile(page, 'crop')
    await screenshotAtWidths(page, 'crop', async (p) => {
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    })
  })

  test('sign', async ({ page }) => {
    await uploadFile(page, 'forms')
    await screenshotAtWidths(page, 'sign', async (p) => {
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    })
  })

  test('edit', async ({ page }) => {
    await uploadFile(page, 'edit')
    await screenshotAtWidths(page, 'edit', async (p) => {
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    })
  })

  test('stamps', async ({ page }) => {
    await uploadFile(page, 'stamps')
    await screenshotAtWidths(page, 'stamps', async (p) => {
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    })
  })

  test('scan empty', async ({ page }) => {
    await page.goto('/')
    await page.click('[data-tool-id="scan"]')
    await page.waitForTimeout(500)
    await screenshotAtWidths(page, 'scan-empty', async (p) => {
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    })
  })
})
