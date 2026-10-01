import { test, expect } from '@playwright/test'

/**
 * Visual regression.
 *
 * Everything else in this suite checks behaviour and geometry: that a card is
 * the right size, that a page does not overflow, that a click does something.
 * None of that notices colour. A design token changed to the wrong value, a
 * focus ring that stops contrasting against its background, a control that goes
 * invisible in one theme — all of those pass every other test in this suite.
 *
 * Dark mode was the worst of it: the app ships two full palettes and not one
 * test mentioned either. That is what these are for.
 *
 * What they are good at, measured rather than assumed: a 40px change to the card
 * padding moves 3% of the page's pixels and fails loudly, in both themes.
 *
 * What they are bad at: a dark-theme text token nudged from #F2F1F7 to #C9C8D6 —
 * enough to matter, invisible in a diff — moves well under a thousand pixels on
 * a full page and passes. Text is a vanishingly small fraction of an image, so
 * this test is close to blind to it by construction. e2e/contrast.spec.ts covers
 * colour properly, by measuring it.
 *
 * Scope is deliberately narrow — three screens, viewport only, light and dark.
 * Full-page captures of the long marketing pages were tried and rejected: they
 * are ~380 KB of PNG each and they fail on any wording change, which trains
 * people to re-record baselines instead of reading the diff.
 *
 * These hold up because the fonts are self-hosted and bundled, so there is no
 * system font rendering to differ between machines.
 *
 * PNG, not JPEG. JPEG at quality 92 is roughly the same size here and was tried:
 * its own compression artefacts move around between runs, and two of three
 * consecutive runs disagreed with their own baseline. A visual test that fails
 * at random gets deleted, so the format that is reliably identical wins over
 * the one that is marginally smaller.
 */

/**
 * Puts the page in its finished state before the capture.
 *
 * Sleeping for "long enough" is how this test went flaky: at 400 ms the entrance
 * animations were still running and Playwright reported "failed to take two
 * consecutive stable screenshots" on two runs out of three. Disabling animation
 * and transition outright settles the page instantly, which is both faster and
 * the only version that is deterministic — there is no window for a slow frame
 * to land inside.
 *
 * The mascot is a timer-driven sprite, so it is removed rather than frozen.
 */
const SETTLE = `
  .mascot-bubble, .mascot-root, [class*="mascot"] { display: none !important; }
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
    caret-color: transparent !important;
  }
`

/**
 * A small tolerance, deliberately.
 *
 * Zero would fail on anti-aliasing of a single subpixel. A large one would hide
 * the regressions this is for. This is wide enough for text rendering jitter and
 * narrow enough that a missing element, a shifted column or a wrong colour is
 * still a failure.
 */
const TOLERANCE = { maxDiffPixelRatio: 0.002 }

/**
 * Each screen names the element that proves it has finished rendering.
 *
 * Every route's component is lazily imported, so the page is still growing when
 * the first screenshot is taken and is taller by the second: Playwright
 * reported the home page as 3375px in one frame and 4442px in the next, which is
 * not a rendering difference but half the page arriving late. Sleeping long
 * enough hides this by luck; waiting for the content does it on purpose.
 */
const SCREENS = [
  { name: 'home', path: '/', ready: '.tool-tile' },
  { name: 'flows', path: '/flows', ready: '.flowOp, .flowEmpty, .flowNewCard' },
  { name: 'merge', path: '/merge-pdf', ready: '.upload-container' },
] as const

for (const theme of ['light', 'dark'] as const) {
  for (const screen of SCREENS) {
    test(`${screen.name} in ${theme}`, async ({ page }) => {
      await page.addInitScript((mode) => {
        window.localStorage.setItem('theme', mode)
      }, theme)

      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(screen.path)

      // The route's own content, then its chunks, then the images and fonts it
      // pulled in. Any earlier and the capture records a half-built page.
      await expect(page.locator(screen.ready).first()).toBeVisible()
      await page.waitForLoadState('networkidle')

      /*
       * Wait for the page to stop changing height.
       *
       * networkidle is not enough under load. It reports no in-flight requests,
       * but a webfont requested by text that has only just rendered is not yet a
       * request — so the capture catches the page in a fallback face and the
       * screenshot is a few hundred pixels out. That is what made the home page
       * fail at two workers and pass at one: it is by far the heaviest, so it is
       * the one still receiving fonts when the machine is busy.
       *
       * Comparing consecutive layout heights catches both late fonts and late
       * images, because both change how much room the text takes.
       */
      await page.waitForFunction(
        () => {
          const w = window as unknown as { __lastH?: number; __stable?: number; __h?: number }
          const h = document.body.scrollHeight
          if (w.__h === h) {
            w.__stable = (w.__stable ?? 0) + 1
          } else {
            w.__h = h
            w.__stable = 0
          }
          return (w.__stable ?? 0) >= 4
        },
        undefined,
        { polling: 100, timeout: 15_000 }
      )

      // The theme is applied by adding a class to the root element; if the
      // toggle silently stopped working, this screenshot would still be taken —
      // of the wrong theme — and would match nothing. Assert it first.
      const isLight = await page.evaluate(() =>
        document.documentElement.classList.contains('light-theme')
      )
      expect(isLight, `expected the ${theme} theme to be applied`).toBe(theme === 'light')

      await page.addStyleTag({ content: SETTLE })
      await page.evaluate(() => document.fonts.ready)
      // One frame for the stylesheet to apply and fonts to lay out.
      await page.evaluate(() => new Promise(requestAnimationFrame))

      await expect(page.locator('body')).toHaveScreenshot(`${screen.name}-${theme}.png`, {
        ...TOLERANCE,
        animations: 'disabled',
      })
    })
  }
}

test('the theme toggle actually changes what is on screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(page.locator('main')).toBeVisible()

  const isLight = () =>
    page.evaluate(() => document.documentElement.classList.contains('light-theme'))

  const before = await isLight()
  await page.getByRole('button', { name: 'Toggle Theme' }).click()
  await expect.poll(isLight).toBe(!before)

  // And it survives a reload, which is what a stored preference has to do.
  await page.reload()
  await expect.poll(isLight).toBe(!before)
})