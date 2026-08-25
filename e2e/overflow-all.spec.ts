import { test } from '@playwright/test'

const WIDTHS = [320, 360, 375, 390, 412, 430, 480, 600, 768, 800, 1024, 1280, 1366, 1440, 1600, 1920, 2560]

const TOOLS = [
  'merge', 'split', 'compress', 'convert', 'edit', 'organize',
  'forms', 'crop', 'stamps', 'security', 'scan', 'repair', 'meta', 'batchScan'
]

test.setTimeout(180000)

async function measureOverflow(page: any) {
  return page.evaluate(() => {
    const doc = document.documentElement
    const body = document.body
    return Math.max(doc.scrollWidth - doc.clientWidth, body.scrollWidth - body.clientWidth)
  })
}

test('all tools render without horizontal overflow at every target width', async ({ page }) => {
  for (const tool of TOOLS) {
    await page.goto('/')
    await page.locator(`[data-tool-id="${tool}"]`).first().waitFor({ timeout: 30000 })
    await page.click(`[data-tool-id="${tool}"]`)
    await page.waitForTimeout(500)

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 })
      await page.waitForTimeout(80)
      const overflow = await measureOverflow(page)
      if (overflow > 1) {
        throw new Error(`Horizontal overflow (${overflow}px) for tool "${tool}" at ${width}px`)
      }
    }
  }
})

test('dashboard renders without horizontal overflow at every target width', async ({ page }) => {
  await page.goto('/')
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 })
    await page.waitForTimeout(80)
    const overflow = await measureOverflow(page)
    if (overflow > 1) {
      throw new Error(`Horizontal overflow (${overflow}px) for dashboard at ${width}px`)
    }
  }
})
