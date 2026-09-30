import { test, expect, Page } from '@playwright/test'

/**
 * Every route starts at the top.
 *
 * This app does its own routing rather than using the browser's, so no
 * navigation ever actually happens and the browser never resets the scroll
 * position for us. Without this, moving from the tool grid — thousands of pixels
 * of tiles — to a tool left that tool showing from wherever the previous page
 * was scrolled to, which reads as a page that failed to render its header.
 *
 * The subtle case is worth naming: the position often lands at some arbitrary
 * non-zero offset rather than the previous one, because the new page is shorter
 * and the browser clamps. So it does not look like "still scrolled down", it
 * looks like "the page came up in the wrong place", which is why it survived as
 * long as it did.
 */

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY))

async function scrollToBottom(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.mouse.wheel(0, 2000)
  await page.waitForTimeout(400)
}

test.describe('a route always opens at the top', () => {
  test('from the tool grid to a tool', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await page.locator('.tool-tile').first().waitFor()
    await page.waitForTimeout(1000)

    await scrollToBottom(page)
    expect(await scrollY(page)).toBeGreaterThan(500)

    await page.locator('.tool-tile[data-tool-id="merge"]').click()
    await expect(page).toHaveURL(/\/merge-pdf/)
    await page.waitForTimeout(600)
    expect(await scrollY(page)).toBe(0)
  })

  test('from one tool to another, both long pages', async ({ page }) => {
    // Tool pages carry their own SEO content below the fold, so both ends of
    // this have somewhere to be scrolled — which is exactly when the old
    // position survived.
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/compress-pdf')
    await page.waitForTimeout(900)

    await scrollToBottom(page)
    expect(await scrollY(page)).toBeGreaterThan(200)

    await page.locator('a[href="/split-pdf"]').first().click()
    await expect(page).toHaveURL(/\/split-pdf/)
    await page.waitForTimeout(600)
    expect(await scrollY(page)).toBe(0)
  })

  test('to the flow builder, which is the longest page in the app', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/protect-pdf')
    await page.waitForTimeout(900)
    await scrollToBottom(page)
    expect(await scrollY(page)).toBeGreaterThan(200)

    await page.locator('a[href="/flows"]').first().click()
    await expect(page).toHaveURL(/\/flows/)
    await page.waitForTimeout(600)
    expect(await scrollY(page)).toBe(0)
  })

  test('from a guide back into a tool', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/guides')
    await page.waitForTimeout(1200)
    await scrollToBottom(page)

    await page.locator('a[href="/compress-pdf"]').first().click()
    await expect(page).toHaveURL(/\/compress-pdf/)
    await page.waitForTimeout(600)
    expect(await scrollY(page)).toBe(0)
  })

  test('a reload keeps the reading position the browser restored', async ({ page }) => {
    // Deliberately the opposite of the above. Re-reading a half-finished page
    // and landing at the top of it is disorienting, so the fix must not reach
    // the initial render of a document.
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/compress-pdf')
    await page.waitForTimeout(900)
    await page.evaluate(() => window.scrollTo(0, 900))
    await page.waitForTimeout(300)

    await page.reload()
    await page.waitForTimeout(1200)
    expect(await scrollY(page)).toBeGreaterThan(300)
  })

  test('going back to the tools list also starts at the top', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/flows')
    await page.waitForTimeout(900)
    await scrollToBottom(page)

    await page.getByRole('button', { name: /All flows/ }).click()
    await page.waitForTimeout(500)
    expect(await scrollY(page)).toBe(0)
  })
})
