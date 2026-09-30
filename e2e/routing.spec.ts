import { test, expect } from '@playwright/test'

/**
 * Navigation.
 *
 * The app used to route itself: the store held `activePath`, an effect wrote it
 * into the address bar with `pushState`, and a `popstate` listener read it back.
 * The URL and the store were two sources of truth that had to be kept in step by
 * hand, and the ways they fell out of step all looked like layout bugs — a page
 * that came up scrolled to the wrong offset, a merge view that would not centre.
 *
 * These pin the behaviour that took over: the address bar is the truth, back and
 * forward move through history properly, and a legacy hash link still lands on
 * the canonical path.
 */

test.describe('navigation', () => {
  test('back and forward move through history', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')

    await page.locator('.tool-tile[data-tool-id="merge"]').click()
    await expect(page).toHaveURL(/\/merge-pdf/)

    await page.locator('a[href="/split-pdf"]').first().click()
    await expect(page).toHaveURL(/\/split-pdf/)

    await page.goBack()
    await expect(page).toHaveURL(/\/merge-pdf/)
    // The page has to actually be the merge tool, not just a merge URL.
    await expect(page.getByRole('heading', { name: /Merge PDF/i }).first()).toBeVisible()

    await page.goForward()
    await expect(page).toHaveURL(/\/split-pdf/)
    await expect(page.getByRole('heading', { name: /Split/i }).first()).toBeVisible()
  })

  test('a legacy hash link lands on the canonical path', async ({ page }) => {
    // Old links went out as /#/merge. They have to resolve to the real path so
    // only one URL form is ever in circulation.
    await page.goto('/#/merge')
    await expect(page).toHaveURL(/\/merge-pdf$/)
    await expect(page.getByRole('heading', { name: /Merge PDF/i }).first()).toBeVisible()
  })

  test('a hard load of a tool path serves that tool', async ({ page }) => {
    // Not a client-side navigation — a cold request straight to the deep link,
    // which is how search engines and shared links arrive.
    await page.goto('/compress-pdf')
    await expect(page.getByRole('heading', { name: /Compress/i }).first()).toBeVisible()
  })

  test('the address bar and the rendered route never disagree', async ({ page }) => {
    // The failure this replaces was silent: the store said one tool while the
    // URL said another, and nothing threw.
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await page.locator('.tool-tile[data-tool-id="security"]').click()
    await expect(page).toHaveURL(/\/protect-pdf/)
    await expect(page.getByRole('heading', { name: /Protect/i }).first()).toBeVisible()

    await page.goBack()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.locator('.tool-gallery')).toBeVisible()
  })
})
