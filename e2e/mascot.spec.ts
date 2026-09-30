import { test, expect, Page } from '@playwright/test'

/** Navigate and reveal the companion (it mounts on first interaction). */
async function open(page: Page, path = '/') {
  await page.goto(path)
  // The companion mounts on first interaction; wait for React to attach its
  // listeners before moving the pointer.
  await page.waitForSelector('.app')
  await page.waitForTimeout(200)
  await page.mouse.move(300, 300)
  await page.mouse.move(320, 320)
}

test.describe('Mascot companion', () => {
  test('first visit introduces Snip and can be dismissed', async ({ page }) => {
    await open(page)
    await expect(page.getByText(/Snip/)).toBeVisible({ timeout: 6000 })
    await page.getByRole('button', { name: "Let's go" }).click()
    await expect(page.getByText(/Snip/)).toBeHidden()
    await expect(page.locator('.mascot-character')).toBeVisible()
  })

  test('muting hides the companion and persists across reloads', async ({ page }) => {
    await open(page)
    await expect(page.getByText(/Snip/)).toBeVisible({ timeout: 6000 })
    await page.getByRole('button', { name: 'Mute me' }).click()
    await expect(page.locator('.mascot-character')).toHaveCount(0)

    await page.reload()
    await expect(page.locator('.mascot-character')).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('mascotEnabled'))).toBe('false')
  })

  test('clicking the companion gives a short, useful reaction', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: "Let's go" }).click()
    await expect(page.getByText(/Snip/)).toBeHidden()
    await page.locator('.mascot-character').click()
    await expect(page.locator('.mascot-bubble')).toBeVisible()
    // The opening replies carry real information; later ones turn playful.
    await expect(page.locator('.mascot-bubble')).toContainText(
      /your browser|Drag me|OCR|Repair|found me|Again|live here|bonded/i
    )
  })

  test('companion is present on tool pages and can be muted from settings', async ({ page }) => {
    await open(page, '/merge-pdf')
    await page.getByRole('button', { name: "Let's go" }).click()
    await expect(page.locator('.mascot-character')).toBeVisible()

    await page.locator('.mascot-settings').click()
    await page.getByRole('menuitem', { name: /Mute Snip/ }).click()
    await expect(page.locator('.mascot-character')).toHaveCount(0)
  })

  test('does not cause horizontal overflow on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await open(page)
    await expect(page.locator('.mascot-character')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(1)
  })

  test('works with reduced motion enabled', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page)
    await page.getByRole('button', { name: "Let's go" }).click()
    await expect(page.getByText(/Snip/)).toBeHidden()
    await expect(page.locator('.mascot-character')).toBeVisible()
    await page.locator('.mascot-character').click()
    await expect(page.locator('.mascot-bubble')).toBeVisible()
  })

  test('stays put and does not perch when hovering tool tiles', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: "Let's go" }).click()
    await page.mouse.move(640, 90)
    await page.waitForTimeout(500)
    const root = page.locator('.mascot-root')
    const before = await root.boundingBox()

    await page.hover('[data-tool-id="merge"]')
    await page.waitForTimeout(600)
    await expect(root).toHaveAttribute('data-perched', 'false')
    const after = await root.boundingBox()
    expect(Math.abs(after!.x - before!.x)).toBeLessThan(3)
    expect(Math.abs(after!.y - before!.y)).toBeLessThan(3)
  })

  test('can be dragged to a new position and stays there', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: "Let's go" }).click()
    const root = page.locator('.mascot-root')
    const before = await root.boundingBox()
    const box = await page.locator('.mascot-character').boundingBox()
    const cx = box!.x + box!.width / 2
    const cy = box!.y + box!.height / 2

    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx - 220, cy - 160, { steps: 12 })
    await page.mouse.up()
    await page.waitForTimeout(200)

    const after = await root.boundingBox()
    expect(before!.x - after!.x).toBeGreaterThan(60)
    expect(before!.y - after!.y).toBeGreaterThan(40)

    // The position persists across a reload.
    await page.reload()
    await page.waitForSelector('.app')
    await page.waitForTimeout(200)
    await page.mouse.move(300, 300)
    await page.waitForTimeout(400)
    const reloaded = await root.boundingBox()
    expect(Math.abs(reloaded!.x - after!.x)).toBeLessThan(20)
    expect(Math.abs(reloaded!.y - after!.y)).toBeLessThan(20)
  })

  test('settings exposes the behaviour toggles', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: "Let's go" }).click()
    await page.locator('.mascot-settings').click()
    for (const name of [/Movement/, /Reactions/, /Peekaboo/, /Tips/, /Focus mode/]) {
      await expect(page.getByRole('menuitemcheckbox', { name })).toBeVisible()
    }
  })

  test('covers its eyes while a password field is focused', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: "Let's go" }).click()
    const root = page.locator('.mascot-root')
    await expect(root).toHaveAttribute('data-covering', 'false')
    await page.evaluate(() => {
      const input = document.createElement('input')
      input.type = 'password'
      input.id = 'pw-test'
      document.body.appendChild(input)
      input.focus()
    })
    await expect(root).toHaveAttribute('data-covering', 'true')
    await page.evaluate(() => (document.getElementById('pw-test') as HTMLInputElement).blur())
    await expect(root).toHaveAttribute('data-covering', 'false')
  })

  test('companion settings toggle is keyboard reachable', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: "Let's go" }).click()
    await page.locator('.mascot-settings').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitemcheckbox', { name: /Tips/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menuitemcheckbox', { name: /Tips/ })).toBeHidden()
  })
})
