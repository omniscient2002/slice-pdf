import type { Page } from '@playwright/test'

/**
 * Waits until the page is genuinely stable for layout measurement.
 *
 * Several specs measure geometry (bounding boxes, overlap, horizontal overflow)
 * and previously did so after a blind `waitForTimeout(...)`. That is unreliable:
 * webfonts swap in after `load`, changing text metrics, and framer-motion
 * animates elements for a few hundred ms. Under parallel CPU load both finish
 * later, which is why these specs intermittently timed out on a 2-worker run
 * and passed in isolation.
 *
 * This waits for the three real readiness signals instead of guessing.
 */
export async function waitForStableLayout(page: Page): Promise<void> {
  await page.evaluate(async () => {
    // 1. Webfonts must be applied, or text metrics are measured against a
    //    fallback font and every box is the wrong size.
    if (document.fonts?.ready) {
      try {
        await document.fonts.ready
      } catch {
        /* fonts API unavailable - fall through to the rAF wait */
      }
    }
    // 2. Two animation frames so pending style/layout is committed.
    await new Promise<void>((r) => requestAnimationFrame(() => r()))
    await new Promise<void>((r) => requestAnimationFrame(() => r()))

    // 3. Wait for the document to stop growing. Lazily-loaded tool views and
    //    thumbnail grids keep changing the page height for a few hundred ms,
    //    and a control that is briefly under the fixed footer is a false
    //    positive. Poll until the height is stable across consecutive samples.
    //    Capped tightly: this helper runs many times per spec, and a long poll
    //    under parallel load can itself exhaust the caller's timeout.
    let last = -1
    for (let i = 0; i < 12; i++) {
      const h = document.documentElement.scrollHeight
      if (h === last) break
      last = h
      await new Promise<void>((r) => setTimeout(r, 50))
    }
  })
  // 4. A short settle window for framer-motion transitions to finish.
  await page.waitForTimeout(250)
}
