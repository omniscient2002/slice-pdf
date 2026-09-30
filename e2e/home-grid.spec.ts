import { test, expect, Page } from '@playwright/test'

/**
 * The home page's tool grid.
 *
 * Every card is the same size. The grid used to be a 12-column layout with
 * hand-assigned column spans, giving some tools a half-width tile and others a
 * third-width one. Rows came out flush, but the page still stacked two visibly
 * different card sizes down its length, which reads as a mistake rather than a
 * hierarchy — and it made the layout brittle, since the spans had to be picked
 * so every row came out exactly full and any new tool broke that.
 *
 * It is now an explicit column count per breakpoint, so the assertions are the
 * two things that actually matter: one card size for the whole page, and no
 * holes except on the final row.
 */

interface Row {
  y: number
  count: number
  rightGap: number
  widths: number[]
  heights: number[]
}

interface Sizing {
  widths: number[]
  heights: number[]
}

/** Group tiles into rows by their top edge, then measure each row's fill. */
async function measureGrid(page: Page): Promise<Row[]> {
  return page.evaluate(() => {
    const gallery = document.querySelector('.tool-gallery')
    if (!gallery) return []
    const g = gallery.getBoundingClientRect()
    const tiles = Array.from(document.querySelectorAll('.tool-tile')) as HTMLElement[]

    // Bucketed with a tolerance because the entrance animation can leave tiles a
    // pixel or two apart; grouping by exact y would invent rows that are not.
    const buckets = new Map<number, HTMLElement[]>()
    for (const tile of tiles) {
      const y = Math.round(tile.getBoundingClientRect().y / 10) * 10
      buckets.set(y, [...(buckets.get(y) ?? []), tile])
    }

    return [...buckets.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([y, group]) => {
        const boxes = group.map((t) => t.getBoundingClientRect()).sort((a, b) => a.x - b.x)
        const last = boxes[boxes.length - 1]
        return {
          y,
          count: boxes.length,
          rightGap: Math.round(g.x + g.width - (last.x + last.width)),
          widths: boxes.map((b) => Math.round(b.width)),
          heights: boxes.map((b) => Math.round(b.height)),
        }
      })
  })
}

/** Every tile's box size, regardless of which row it landed in. */
async function measureSizing(page: Page): Promise<Sizing> {
  return page.evaluate(() => {
    const tiles = Array.from(document.querySelectorAll('.tool-tile')) as HTMLElement[]
    return {
      widths: tiles.map((t) => Math.round(t.getBoundingClientRect().width)),
      heights: tiles.map((t) => Math.round(t.getBoundingClientRect().height)),
    }
  })
}

/** Tolerance for subpixel layout and the entrance animation. */
const SAME_SIZE_TOLERANCE = 1

const WIDTHS = [1920, 1440, 1280, 1024, 900, 768, 640, 480, 375]

test.describe('the tool grid', () => {
  for (const width of WIDTHS) {
    test(`every card is the same size at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1400 })
      await page.goto('/')
      await expect(page.locator('.tool-tile').first()).toBeVisible()
      // Wait out the entrance animation so tiles are not caught mid-move.
      await page.waitForTimeout(1200)

      const { widths, heights } = await measureSizing(page)
      expect(widths.length).toBeGreaterThan(0)

      // The point of the test: no tile on the page is a different size to any
      // other, whether or not they share a row.
      const widthSpread = Math.max(...widths) - Math.min(...widths)
      expect(widthSpread, `card widths ranged ${Math.min(...widths)}-${Math.max(...widths)}px`)
        .toBeLessThanOrEqual(SAME_SIZE_TOLERANCE)

      const heightSpread = Math.max(...heights) - Math.min(...heights)
      expect(heightSpread, `card heights ranged ${Math.min(...heights)}-${Math.max(...heights)}px`)
        .toBeLessThanOrEqual(SAME_SIZE_TOLERANCE)
    })

    test(`no holes above the last row at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1400 })
      await page.goto('/')
      await expect(page.locator('.tool-tile').first()).toBeVisible()
      await page.waitForTimeout(1200)

      const rows = await measureGrid(page)
      expect(rows.length).toBeGreaterThan(0)

      // A partially filled final row is normal. A gap partway down the page
      // leaves a hole, so only the last row is allowed to come up short.
      for (const row of rows.slice(0, -1)) {
        expect(row.rightGap, `row at y=${row.y} left a gap of ${row.rightGap}px`).toBeLessThanOrEqual(2)
      }
    })
  }

  test('cards in the same row are the same height', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1400 })
    await page.goto('/')
    await expect(page.locator('.tool-tile').first()).toBeVisible()
    await page.waitForTimeout(1200)

    for (const row of await measureGrid(page)) {
      const spread = Math.max(...row.heights) - Math.min(...row.heights)
      expect(spread, `row at y=${row.y} has heights ${row.heights.join(',')}`).toBeLessThanOrEqual(1)
    }
  })

  test('a description that wraps does not stretch its row', async ({ page }) => {
    // The longest description in the grid, on the narrowest two-column layout.
    // A tile that grew taller than its neighbours would break the uniform size.
    await page.setViewportSize({ width: 640, height: 1400 })
    await page.goto('/')
    await expect(page.locator('.tool-tile').first()).toBeVisible()
    await page.waitForTimeout(1200)

    const { heights } = await measureSizing(page)
    const spread = Math.max(...heights) - Math.min(...heights)
    expect(spread, `card heights ranged ${Math.min(...heights)}-${Math.max(...heights)}px`)
      .toBeLessThanOrEqual(SAME_SIZE_TOLERANCE)
  })

  test('keeps its DOM order, so the grid is not just visually tidy', async ({ page }) => {
    // A grid can look right while reading in a different order to the one a
    // screen reader walks, which is worse than the ragged edge it replaced.
    await page.setViewportSize({ width: 1920, height: 1400 })
    await page.goto('/')
    await expect(page.locator('.tool-tile').first()).toBeVisible()
    await page.waitForTimeout(1200)

    const order = await page.evaluate(() => {
      const tiles = Array.from(document.querySelectorAll('.tool-tile')) as HTMLElement[]
      return tiles.map((t) => {
        const r = t.getBoundingClientRect()
        return { id: t.getAttribute('data-tool-id'), y: Math.round(r.y), x: Math.round(r.x) }
      })
    })

    // Sorted by position, the reading order must match the DOM order.
    const byPosition = [...order].sort((a, b) => a.y - b.y || a.x - b.x)
    expect(byPosition.map((t) => t.id)).toEqual(order.map((t) => t.id))
  })
})