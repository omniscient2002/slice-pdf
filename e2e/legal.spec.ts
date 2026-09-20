import { test, expect } from '@playwright/test'

const LEGAL = [
  { path: '/terms', title: /Terms and Conditions/, h1: 'Terms and Conditions' },
  { path: '/privacy', title: /Privacy Policy/, h1: 'Privacy Policy' },
  { path: '/refund', title: /Refund Policy/, h1: 'Refund Policy' },
  { path: '/cancellation', title: /Cancellation Policy/, h1: 'Cancellation Policy' },
  { path: '/support', title: /Support Slice PDF/, h1: 'Support Slice PDF Studio' },
]

test.describe('Policy pages', () => {
  for (const page_ of LEGAL) {
    test(`${page_.path} is public, has content, title and canonical`, async ({ page }) => {
      await page.goto(page_.path)
      await expect(page).toHaveTitle(page_.title)
      await expect(page.locator('#seo-title')).toHaveText(page_.h1)
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        `https://slicepdf.site${page_.path}`
      )
      await expect(page.locator('.legal-updated')).toContainText('Last updated')
      // Content is present without login and without relying on a backend.
      expect(await page.locator('.legalContent .guide-section').count()).toBeGreaterThan(3)
      // Contact method is available.
      await expect(page.locator('.legalContent')).toContainText('slice.pdf.india@gmail.com')
    })
  }

  test('footer links to every policy page', async ({ page }) => {
    await page.goto('/')
    for (const page_ of LEGAL) {
      await expect(page.locator(`footer a[href="${page_.path}"]`).first()).toBeVisible()
    }
  })

  test('header links to the support page', async ({ page }) => {
    await page.goto('/merge-pdf')
    await expect(page.locator('header a[href="/support"]').first()).toBeVisible()
  })
})
