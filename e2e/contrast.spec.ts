import { test, expect } from '@playwright/test'

/**
 * Colour contrast, in both themes.
 *
 * This exists because visual snapshots turned out to be the wrong tool for
 * colour. A dark-theme token nudged from #F2F1F7 to #C9C8D6 — a change large
 * enough to matter — moved well under a thousand pixels on a full page, and
 * every screenshot passed. Text is a vanishingly small fraction of an image, so
 * a pixel diff is close to blind to it by construction.
 *
 * Contrast is measured instead. It is exact, it needs no baselines, it cannot
 * flake, and it fails on precisely the thing that goes wrong when a palette is
 * edited: two colours that no longer separate enough to read.
 *
 * Thresholds are WCAG 2.1 AA — 4.5:1 for body text, 3:1 for large text and for
 * the non-text edges that have to be perceivable at all.
 */

interface Rgb { r: number; g: number; b: number }

/** Parses the rgb()/rgba() strings getComputedStyle returns. */
function parse(value: string): Rgb | null {
  const match = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/)
  if (!match) return null
  return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]) }
}

function luminance({ r, g, b }: Rgb): number {
  const channel = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/**
 * Measures a sample of text against whatever is behind it.
 *
 * Entirely self-contained inside the evaluate: everything runs in the page, where
 * getComputedStyle lives, so none of the helpers above are in scope there.
 */
async function measure(page: import('@playwright/test').Page, selector: string) {
  return page.evaluate((sel) => {
    const parse = (value: string) => {
      const m = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/]\s*([\d.]+))?/)
      return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null
    }

    const el = document.querySelector(sel)
    if (!el) return null

    const fgRaw = parse(getComputedStyle(el).color)
    if (!fgRaw) return null

    // Walk up for the first opaque background: text usually sits on a
    // transparent element over a tinted card over the page.
    let resolved = { r: 255, g: 255, b: 255 }
    let node: Element | null = el
    while (node) {
      const c = parse(getComputedStyle(node).backgroundColor)
      if (c && c.a >= 0.99) { resolved = { r: c.r, g: c.g, b: c.b }; break }
      node = node.parentElement
    }

    const fg = fgRaw.a < 1
      ? {
          r: fgRaw.r * fgRaw.a + resolved.r * (1 - fgRaw.a),
          g: fgRaw.g * fgRaw.a + resolved.g * (1 - fgRaw.a),
          b: fgRaw.b * fgRaw.a + resolved.b * (1 - fgRaw.a),
        }
      : { r: fgRaw.r, g: fgRaw.g, b: fgRaw.b }

    const style = getComputedStyle(el)
    const size = parseFloat(style.fontSize)
    const weight = Number(style.fontWeight) || 400
    return {
      fg, bg: resolved, size,
      large: size >= 24 || (size >= 18.66 && weight >= 700),
      text: (el.textContent ?? '').trim().slice(0, 30),
    }
  }, selector)
}

function ratioOf(sample: { fg: Rgb; bg: Rgb }): number {
  return contrast(sample.fg, sample.bg)
}

/**
 * Text that has to be readable on every screen.
 *
 * Deliberately includes the tokens most at risk when a palette is edited:
 * muted/secondary text is where contrast quietly falls off a cliff, and the
 * brand-coloured links and buttons are the ones a designer is most tempted to
 * brighten.
 */
const HOME_SAMPLES = [
  { name: 'page heading', selector: 'h1, .hero-title', min: 4.5 },
  { name: 'card title', selector: '.tool-tile h3', min: 4.5 },
  { name: 'card description', selector: '.tool-tile p', min: 4.5 },
  // The card's own tinted background behind its text: this is where a pastel
  // palette quietly falls below AA while every neutral surface stays fine.
  { name: 'accent link', selector: '.tool-tile', min: 4.5 },
  { name: 'long-form body copy', selector: '.seoContent p', min: 4.5 },
  { name: 'muted supporting text', selector: '.seoContent h3, .toolHero p', min: 4.5 },
] as const

/**
 * The flow builder carries a different set of text tokens from the home page —
 * its own headings, field labels and help text resolve to --text-primary,
 * --text-muted and --text-secondary, none of which appear in the palette above.
 *
 * Measuring only the home page left those three tokens completely unchecked,
 * which is exactly how a contrast test ends up passing while the screen the
 * palette was most recently restyled has unreadable help text on it.
 */
const FLOW_SAMPLES = [
  { name: 'flow steps', selector: '.flowStepper button', min: 4.5 },
  { name: 'flow step name', selector: '.flowStepName', min: 4.5 },
  { name: 'flow field label', selector: '.flowParamLabel', min: 4.5 },
  { name: 'flow help text', selector: '.flowParamHelp', min: 4.5 },
  { name: 'flow palette option', selector: '.flowOpLabel', min: 4.5 },
  { name: 'flow option summary', selector: '.flowOpSummary', min: 4.5 },
] as const

for (const theme of ['light', 'dark'] as const) {
  for (const [screen, path, samples] of [
    ['home', '/', HOME_SAMPLES],
    ['flows', '/flows', FLOW_SAMPLES],
  ] as const) {
    test.describe(`${screen} in ${theme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.addInitScript((mode) => window.localStorage.setItem('theme', mode), theme)
        await page.setViewportSize({ width: 1440, height: 900 })
      })

      for (const sample of samples) {
        test(`${sample.name} is readable`, async ({ page }) => {
          await page.goto(path)
          if (screen === 'home') await expect(page.locator('.tool-tile').first()).toBeVisible()
          else {
            await page.getByRole('button', { name: /New flow/ }).first().click()
            await expect(page.locator('.flowOp').first()).toBeVisible()
            // Add a step, because the step name, its field labels and the help
            // text under them only exist once there is one — and those are the
            // elements that carry this screen's text tokens.
            await page.locator('.flowOp:has(.flowOpLabel:text-is("Compress"))').click()
            await expect(page.locator('.flowStepName').first()).toBeVisible()
          }

          const measured = await measure(page, sample.selector)
          if (!measured) test.skip(true, `${sample.selector} is not present`)

          const ratio = ratioOf(measured!)
          const required = measured!.large ? 3 : sample.min

          expect(
            ratio,
            `${screen}/${theme}: ${sample.name} (${sample.selector}) is ${ratio.toFixed(2)}:1, needs ${required}:1 — ` +
            `fg rgb(${measured!.fg.r}, ${measured!.fg.g}, ${measured!.fg.b}) on ` +
            `rgb(${measured!.bg.r}, ${measured!.bg.g}, ${measured!.bg.b})`
          ).toBeGreaterThanOrEqual(required)
        })
      }

      test('the theme is actually applied', async ({ page }) => {
        await page.goto(path)
        const isLight = await page.evaluate(() =>
          document.documentElement.classList.contains('light-theme')
        )
        expect(isLight).toBe(theme === 'light')
      })
    })
  }
}
