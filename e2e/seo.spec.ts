import { test, expect } from '@playwright/test'

test.describe('SEO architecture', () => {
  test('each tool has its own URL, title and canonical', async ({ page }) => {
    await page.goto('/merge-pdf')
    await expect(page).toHaveTitle(/Merge PDF Online Free/)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://slicepdf.site/merge-pdf'
    )
    await expect(page.locator('#seo-content h1')).toHaveText('Merge PDF files into one document')
    await expect(page.locator('#seo-content')).toContainText('Frequently asked questions')
  })

  test('conversion sub-pages have their own URL and content', async ({ page }) => {
    await page.goto('/pdf-to-excel')
    await expect(page).toHaveURL(/\/pdf-to-excel$/)
    await expect(page).toHaveTitle(/PDF to Excel/)
    await expect(page.locator('#seo-content h1')).toHaveText('Convert PDF to Excel (XLSX)')
  })

  test('legacy hash deep links migrate to clean paths', async ({ page }) => {
    await page.goto('/#/compress')
    await expect(page).toHaveURL(/\/compress-pdf$/)
    await expect(page.locator('#seo-content h1')).toHaveText('Compress PDF files and reduce their size')
  })

  test('dashboard tiles are crawlable links', async ({ page }) => {
    await page.goto('/')
    const tile = page.locator('a.tool-tile[data-tool-id="split"]')
    await expect(tile).toHaveAttribute('href', '/split-pdf')
  })
})
