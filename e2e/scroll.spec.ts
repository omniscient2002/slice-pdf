import { test, expect, Page } from '@playwright/test'

/**
 * Every route starts at the top, and nothing scrolls on a fresh load.
 *
 * The subtle case is worth naming: when a position does survive a navigation,
 * it often lands at an arbitrary non-zero offset rather than the previous one,
 * because the new page is shorter and the browser clamps. So it does not look
 * like "still scrolled down", it looks like "the page came up in the wrong
 * place", which is why it survived as long as it did.
 *
 * The second half of this file is the other half of that rule: a *load* must not
 * scroll, because on a load the position the reader was at is the thing worth
 * keeping.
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

  test('loading a page does not scroll it away from where it was', async ({ page }) => {
    // Deliberately the opposite of the above: re-opening a half-read page and
    // landing at the top of it is disorienting, so the reset must not reach the
    // initial render.
    //
    // This asserts what the app is responsible for — that it makes no scroll
    // call on load — rather than what the browser is responsible for. Chromium
    // under Playwright performs no scroll restoration on reload() at all, so a
    // test that watched the position after a reload was measuring the harness,
    // and it failed for a reason that had nothing to do with this app. It also
    // would not have caught the real bug: a reset that fires on mount would
    // leave the recorded call count non-zero even where the browser restores.
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => {
      const w = window as any
      w.__scrollCalls = []
      const original = w.scrollTo.bind(w)
      w.scrollTo = (...args: unknown[]) => {
        w.__scrollCalls.push(JSON.stringify(args))
        return original(...args)
      }
    })

    await page.goto('/compress-pdf')
    await page.waitForTimeout(900)
    expect(await page.evaluate(() => (window as any).__scrollCalls)).toEqual([])

    await page.evaluate(() => window.scrollTo(0, 900))
    await page.reload()
    await page.waitForTimeout(1200)
    expect(await page.evaluate(() => (window as any).__scrollCalls)).toEqual([])
  })

  test('leaving a flow and coming back starts at the top', async ({ page }) => {
    // /flows opens on its list, and its builder, run screen and per-file panels
    // are all the same URL — switching between them is component state, so no
    // router sees it happen. This is the transition that quietly kept the old
    // offset, because there is no navigation for anything to reset on.
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/flows')
    await page.waitForTimeout(900)

    const openFlow = page.getByRole('button', { name: /Build|New flow/ }).first()
    await openFlow.click()
    await page.waitForTimeout(700)

    await scrollToBottom(page)
    expect(await scrollY(page)).toBeGreaterThan(200)

    await page.getByRole('button', { name: /All flows/ }).first().click()
    await page.waitForTimeout(600)
    expect(await scrollY(page)).toBe(0)
  })
})
