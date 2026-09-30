import { test } from '@playwright/test'
import { waitForStableLayout } from './support'

const WIDTHS = [320, 360, 375, 390, 412, 430, 480, 600, 768, 800, 1024, 1280, 1366, 1440, 1600, 1920, 2560]

const TOOLS = [
  'merge', 'split', 'compress', 'convert', 'edit', 'organize',
  'forms', 'crop', 'stamps', 'security', 'scan', 'repair', 'meta', 'batchScan'
]

// 14 tools x 17 widths is 238 layout measurements in a single test, and a
// settled run of it takes about two minutes on its own. Against a three minute
// budget that only leaves enough headroom to pass while the machine happens to
// be idle, so it failed as a timeout whenever the rest of the suite ran in
// parallel alongside it. The assertion is fine; the budget was not.
test.setTimeout(600000)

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
      await waitForStableLayout(page)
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
    await waitForStableLayout(page)
    const overflow = await measureOverflow(page)
    if (overflow > 1) {
      throw new Error(`Horizontal overflow (${overflow}px) for dashboard at ${width}px`)
    }
  }
})
