import { test, expect } from '@playwright/test'

/**
 * Accessibility of the flow builder and its run screen.
 *
 * The flow builder is the most capable thing in this app and, until recently,
 * the only drag surface that could not be operated with a keyboard. This covers
 * the parts a screen reader depends on, because those are the parts that break
 * quietly: a `data-status` attribute and an icon look complete in the markup and
 * say nothing at all when read out.
 *
 * These assert the accessible name and role directly rather than checking that
 * an attribute is present, so an empty `aria-label` fails here.
 */

test.describe('the flow builder can be operated without a mouse', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto('/flows')
    await page.getByRole('button', { name: /New flow/ }).first().click()
    await page.setInputFiles('input[type="file"]', 'e2e/sample.pdf')
    await expect(page.locator('.flowInputItem').first()).toBeVisible()
  })

  test('every step has named move controls, not a bare grip', async ({ page }) => {
    for (const label of ['Split', 'Compress']) {
      await page.locator(`.flowOp:has(.flowOpLabel:text-is("${label}"))`).click()
      await expect(page.locator('.flowStepName').filter({ hasText: label })).toBeVisible()
    }

    // The focused stage is the last one added; its move controls name it.
    const later = page.getByRole('button', { name: 'Move Compress later' })
    const earlier = page.getByRole('button', { name: 'Move Compress earlier' })
    await expect(later).toHaveAttribute('type', 'button')
    await expect(earlier).toHaveAttribute('type', 'button')
    // Last of two: later is disabled, earlier is not.
    await expect(later).toBeDisabled()
    await expect(earlier).toBeEnabled()

    await page.getByRole('button', { name: 'Stage 1: Split', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Move Split earlier' })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Move Split later' })).toBeEnabled()
  })

  test('a move control is reachable by Tab, and shows a focus ring', async ({ page }) => {
    await page.locator('.flowOp:has(.flowOpLabel:text-is("Split"))').click()
    await page.locator('.flowOp:has(.flowOpLabel:text-is("Compress"))').click()
    const move = page.getByRole('button', { name: 'Move Compress earlier' })

    // Tabbed to rather than focused programmatically: :focus-visible only matches
    // when the browser believes the user is navigating by keyboard, so a
    // programmatic focus() would pass the ring check without ever proving a
    // keyboard user can get there.
    await page.evaluate(() => {
      const first = document.querySelector<HTMLElement>(
        'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
      )
      first?.focus()
    })
    let reached = false
    for (let i = 0; i < 60 && !reached; i++) {
      await page.keyboard.press('Tab')
      reached = await move.evaluate((el) => el === document.activeElement)
    }
    expect(reached, 'the move control could not be reached with Tab').toBe(true)

    // Having arrived, it has to be visible — a keyboard user cannot see where
    // they are without it.
    const outline = await move.evaluate((el) => getComputedStyle(el).outlineStyle)
    expect(outline).not.toBe('none')
  })

  test('settings are labelled inputs, not unlabelled controls', async ({ page }) => {
    await page.locator('.flowOp:has(.flowOpLabel:text-is("Compress"))').click()

    // Every control in the step's parameter area resolves to an accessible name,
    // via <label> or aria-label.
    const unnamed = await page.evaluate(() => {
      const controls = Array.from(
        document.querySelectorAll<HTMLElement>('.flowParams input, .flowParams select')
      )
      return controls.filter((el) => {
        if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return false
        const id = el.getAttribute('id')
        if (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)) return false
        // A wrapping label counts too.
        return !el.closest('label')
      }).length
    })
    expect(unnamed).toBe(0)
  })

  test('every palette operation is a plain keyboard button', async ({ page }) => {
    // Each operation is a native button: Tab reaches it, Enter adds it. Reads
    // the option's own label rather than the button's whole text, which is the
    // label and the summary run together.
    const label = await page.evaluate(() =>
      document.querySelector<HTMLElement>('.flowOp:not([disabled]) .flowOpLabel')?.textContent?.trim() ?? ''
    )
    expect(label).not.toBe('')
    await page.evaluate(() => {
      document.querySelector<HTMLElement>('.flowOp:not([disabled])')?.focus()
    })
    await expect(page.evaluate(() => document.activeElement?.className)).resolves.toMatch(/flowOp/)

    // And Enter adds the focused operation.
    await page.keyboard.press('Enter')
    await expect(page.locator('.flowStepName')).toHaveCount(1)
    expect(await page.locator('.flowStepName').first().textContent()).toBe(label)
  })

  test('an option that cannot be added is disabled and says so', async ({ page }) => {
    const unlock = page.locator('.flowOp:has(.flowOpLabel:text-is("Unlock"))')
    // Once a PDF is the input, Unlock has nothing to unlock.
    await expect(unlock).toBeDisabled()
    await expect(unlock).toContainText(/not locked/i)
    // A disabled native button is never a tab stop at all.
    await expect(unlock).toBeDisabled()
    expect(await unlock.evaluate((el) => (el as HTMLButtonElement).disabled)).toBe(true)
  })
})

test.describe('a run reports itself', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto('/flows')
    await page.getByRole('button', { name: /New flow/ }).first().click()
    await page.setInputFiles('input[type="file"]', ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await expect(page.locator('.flowInputItem').first()).toBeVisible()
    await page.locator('.flowOp:has(.flowOpLabel:text-is("Compress"))').click()
  })

  test('the progress bar has a name and a real range', async ({ page }) => {
    await page.getByRole('button', { name: 'Final', exact: true }).click()
    await page.getByRole('button', { name: /^Run on/ }).click()
    const bar = page.getByRole('progressbar')
    await expect(bar).toBeVisible()

    // A progressbar without min/max is an orphan number to a screen reader.
    await expect(bar).toHaveAttribute('aria-valuemin', '0')
    await expect(bar).toHaveAttribute('aria-valuemax', '100')
    await expect(bar).toHaveAttribute('aria-label', 'Flow progress')

    // And it says what the number means.
    const text = await bar.getAttribute('aria-valuetext')
    expect(text).toMatch(/\d+ files? finished/)
  })

  test('a run announces where it has got to', async ({ page }) => {
    await page.getByRole('button', { name: 'Final', exact: true }).click()
    await page.getByRole('button', { name: /^Run on/ }).click()

    // A batch can run for minutes reporting itself only by a filling bar. This
    // is the only thing a screen reader hears.
    // Scoped to the run screen on purpose: the companion mascot's speech bubble
    // is also a polite live region, so an unscoped selector matches both and
    // this would be testing whichever one happened to speak last.
    const status = page.locator('.flowRun [role="status"][aria-live="polite"]')
    await expect(status).toBeAttached()

    // Two files compress fast enough to be finished before this reads anything,
    // so both forms count as correct — what matters is that the region always
    // carries a sentence describing where the run got to, rather than sitting
    // empty or showing a bare number.
    await expect(status).toHaveText(
      /\d+ of \d+ files finished|Finished\. \d+ files? ready\.|Finished with \d+ files? that failed/
    )
  })

  test('each file states its own outcome in words', async ({ page }) => {
    await page.getByRole('button', { name: 'Final', exact: true }).click()
    await page.getByRole('button', { name: /^Run on/ }).click()
    await expect(page.locator('.flowRunRow').first()).toBeVisible({ timeout: 90_000 })

    // Rows are marked done or failed by an icon and a data attribute. Both are
    // invisible when read out, and the colour is invisible to anyone who cannot
    // separate the icon colours.
    const states = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.flowRunRow')).map((row) => ({
        status: row.getAttribute('data-status'),
        text: row.querySelector('.visually-hidden')?.textContent?.trim() ?? '',
      }))
    )
    expect(states.length).toBeGreaterThan(0)
    for (const row of states) {
      expect(row.text, `row in state "${row.status}" says nothing`).not.toBe('')
      expect(['Waiting', 'Working', 'Done', 'Failed', 'Needs you', 'Stopped', 'Skipped'])
        .toContain(row.text)
    }
  })
})