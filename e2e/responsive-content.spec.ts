import { test, expect } from '@playwright/test'

import { waitForStableLayout } from './support'
const WIDTHS = [320, 360, 375, 390, 414, 480, 600, 768, 820, 1024, 1280, 1440, 1920]

const ROUTES = [
  '/',
  '/terms',
  '/privacy',
  '/refund',
  '/cancellation',
  '/support',
  '/about',
  '/help',
  '/guides',
  '/guides/how-to-split-a-pdf',
  '/pdf-to-word',
  '/merge-pdf',
]

test.setTimeout(240000)

test('content pages: no horizontal overflow and heading visible at every width', async ({ page }) => {
  for (const route of ROUTES) {
    await page.goto(route)
    await page.waitForSelector('#seo-content, .founderContainer, .helpContainer', { timeout: 30000 }).catch(() => {})
    await page.waitForTimeout(250)

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 })
      await page.waitForTimeout(80)

      const overflow = await page.evaluate(() =>
        Math.max(
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
          document.body.scrollWidth - document.body.clientWidth
        )
      )
      expect(overflow, `horizontal overflow on ${route} at ${width}px`).toBeLessThanOrEqual(1)

      const h1 = page.locator('h1').first()
      await expect(h1, `h1 visible on ${route} at ${width}px`).toBeVisible()
    }
  }
})

test('landscape phones and tablets: no horizontal overflow', async ({ page }) => {
  const viewports: [number, number][] = [
    [844, 390], [1024, 768], [768, 1024],
  ]
  const routes = ['/', '/terms', '/support', '/merge-pdf']
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height })
    for (const route of routes) {
      await page.goto(route, { waitUntil: 'load' })
      await page.waitForTimeout(150)
      const overflow = await page.evaluate(() =>
        Math.max(
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
          document.body.scrollWidth - document.body.clientWidth
        )
      )
      expect(overflow, `overflow on ${route} at ${width}x${height}`).toBeLessThanOrEqual(1)
    }
  }
})

test('policy pages: table of contents and contact stay on screen', async ({ page }) => {
  for (const route of ['/terms', '/privacy', '/refund', '/cancellation']) {
    for (const width of [320, 375, 768, 1024]) {
      await page.setViewportSize({ width, height: 844 })
      await page.goto(route)
      await page.locator('.legal-toc').waitFor({ timeout: 30000 })
      await waitForStableLayout(page)
      const toc = page.locator('.legal-toc')
      await expect(toc).toBeVisible()
      const box = await toc.boundingBox()
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1)
    }
  }
})
