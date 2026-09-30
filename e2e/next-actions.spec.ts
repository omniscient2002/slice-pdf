import { test, expect, Page } from '@playwright/test'

/**
 * What you can do with the file you have just produced.
 *
 * Two things are being protected here. First, that the common next moves sit
 * next to the download — after a merge, "compress it" should not be a menu away.
 * Second, and more importantly, that the options are *restricted to what the
 * output actually is*. Offering Unlock on a file with no password, or a page
 * orderer on a Word document, teaches nothing and costs a click to find out.
 *
 * These also guard a bug this feature exposed: eight of the thirteen tool views
 * never put their output anywhere the success screen could read, so the row
 * either did not appear or described the *previous* tool's file.
 */

const chip = (page: Page) => page.locator('.nextActionBtn')
const dropdown = (page: Page) => page.locator('.nextActionsMore select')

async function runTool(page: Page, url: string, files: string | string[], act: () => Promise<void>) {
  await page.goto(url)
  await page.setInputFiles('input[type="file"]', files)
  await act()
  await expect(page.locator('.nextActions')).toBeVisible({ timeout: 90_000 })
}

test.describe('the common next moves sit next to the download', () => {
  test('after a merge, compress is one click away', async ({ page }) => {
    await runTool(page, '/merge-pdf', ['e2e/sample.pdf', 'e2e/sample.pdf'], async () => {
      await page.getByRole('button', { name: /Merge PDFs/ }).click()
    })

    // Download and follow-ups in one cluster, download first.
    const labels = await chip(page).allTextContents()
    expect(labels.length).toBeGreaterThanOrEqual(3)
    expect(labels.join(' ')).toMatch(/Compress/i)

    // And they are near the download, not somewhere else on the page.
    const download = await page.getByRole('button', { name: /Download/i }).first().boundingBox()
    const firstChip = await chip(page).first().boundingBox()
    expect(download).not.toBeNull()
    expect(firstChip).not.toBeNull()
    expect(firstChip!.y).toBeGreaterThan(download!.y - 40)
    expect(Math.abs(firstChip!.y - download!.y)).toBeLessThan(220)
  })

  test('everything else that works is one dropdown away', async ({ page }) => {
    await runTool(page, '/merge-pdf', ['e2e/sample.pdf', 'e2e/sample.pdf'], async () => {
      await page.getByRole('button', { name: /Merge PDFs/ }).click()
    })

    const options = await dropdown(page).locator('option').allTextContents()
    expect(options[0]).toMatch(/More actions/)
    expect(options.length).toBeGreaterThan(4)
  })

  test('choosing from the dropdown carries the result into that tool', async ({ page }) => {
    await runTool(page, '/merge-pdf', ['e2e/sample.pdf', 'e2e/sample.pdf'], async () => {
      await page.getByRole('button', { name: /Merge PDFs/ }).click()
    })

    // 'organize' rather than 'compress': compress is one of the three chips, and
    // the dropdown deliberately holds only what the chips did not take.
    // noWaitAfter: the store swap replaces this select mid-action.
    await dropdown(page).selectOption('organize', { force: true, noWaitAfter: true })
    await expect(page).toHaveURL(/\/organize-pdf/)

    // The merged result arrived as the workspace file. Asserted on the header's
    // file count rather than a tool-specific card class — each of the thirteen
    // views renders its file list differently, and the count is the one thing
    // they all agree on.
    await expect(page.locator('.navFileCount')).toHaveText('1 file', { timeout: 15_000 })
    // And it is the merged document, not one of the two inputs.
    await expect(page.locator('body')).toContainText(/merged/i)
  })
})

test.describe('the options are restricted to what the output actually is', () => {
  test('a protected file offers Unlock and nothing that throws on it', async ({ page }) => {
    await runTool(page, '/protect-pdf', 'e2e/sample.pdf', async () => {
      const fields = page.locator('input[type="password"]')
      await fields.first().fill('correct-horse')
      await fields.nth(1).fill('correct-horse')
      await page.getByRole('button', { name: /Encrypt PDF/ }).click()
    })

    const labels = await chip(page).allTextContents()
    expect(labels).toEqual(['Unlock it'])

    // No dropdown at all: a second option here would immediately error.
    await expect(dropdown(page)).toHaveCount(0)
    // And it says why, rather than leaving the user to wonder.
    await expect(page.locator('.nextActionsNote')).toContainText(/unlocked file/i)

    // The permissions warning this tool reports now reaches the screen too —
    // it never did, because this view never published its output.
    await expect(page.locator('.resultWarnings')).toBeVisible()
  })

  test('Unlock from the row really opens the security tool with that file', async ({ page }) => {
    await runTool(page, '/protect-pdf', 'e2e/sample.pdf', async () => {
      const fields = page.locator('input[type="password"]')
      await fields.first().fill('correct-horse')
      await fields.nth(1).fill('correct-horse')
      await page.getByRole('button', { name: /Encrypt PDF/ }).click()
    })

    await chip(page).first().click()
    await expect(page).toHaveURL(/\/protect-pdf|\/security/)

    // The locked file arrived, was recognised as locked, and the tool switched
    // to Unlock — an encrypted file here is an unlock job by definition. All
    // three depend on `outputToPdfFile` recording *why* it could not read the
    // bytes; before that the file travelled as an apparently-open PDF.
    //
    // Asserted on "Enter the password" rather than /password/i, because the
    // Protect tab's heading is "Set a password" and matches too.
    await expect(page.locator('.protect-title')).toHaveText('Enter the password')
    await expect(page.locator('.protect-description'))
      .toHaveText('Provide the correct password to remove encryption.')
    await expect(page.getByRole('button', { name: /Unlock PDF/ })).toBeVisible()
  })

  test('a Word document offers only the way back to PDF', async ({ page }) => {
    test.setTimeout(180_000)
    await runTool(page, '/pdf-to-word', 'e2e/sample.pdf', async () => {
      await page.getByRole('button', { name: /Convert Document/ }).click()
    })

    const labels = await chip(page).allTextContents()
    expect(labels).toEqual(['Back to PDF'])
    // Nothing reads a .docx, so no page orderer, no splitter, no cropper.
    await expect(dropdown(page)).toHaveCount(0)

    await dropdown(page).selectOption({ label: /nothing/ }).catch(() => {})
    await chip(page).first().click()
    await expect(page).toHaveURL(/\/pdf-to-word|convert/)
  })

  test('an unencrypted PDF never offers Unlock', async ({ page }) => {
    await runTool(page, '/compress-pdf', 'e2e/sample.pdf', async () => {
      await page.getByRole('button', { name: /^Compress/ }).first().click()
    })

    const all = [...(await chip(page).allTextContents()), ...(await dropdown(page).locator('option').allTextContents())]
    expect(all.join(' ')).not.toMatch(/unlock/i)
  })
})

test.describe('a step that produced many files', () => {
  test('offers the operations that work on a whole batch, and says how many', async ({ page }) => {
    await runTool(page, '/split-pdf', ['e2e/sample.pdf', 'e2e/sample.pdf'], async () => {
      await page.getByRole('button', { name: /Split all PDFs/ }).click()
    })

    const labels = await chip(page).allTextContents()
    expect(labels.join(' ')).toMatch(/Compress all \d+ files/)
    expect(labels.join(' ')).toMatch(/all \d+ files/)
  })

  test('drops the operations where one setting for all of them is not a decision', async ({ page }) => {
    // "Split these into sections" is two decisions, not one; offering it would
    // produce wrong files rather than an error.
    await runTool(page, '/split-pdf', ['e2e/sample.pdf', 'e2e/sample.pdf'], async () => {
      await page.getByRole('button', { name: /Split all PDFs/ }).click()
    })

    const labels = await chip(page).allTextContents()
    expect(labels.some((l) => /split/i.test(l))).toBe(false)
    expect(labels.some((l) => /organize|reorder/i.test(l))).toBe(false)
  })

  test('carries every file across, not just the first', async ({ page }) => {
    await runTool(page, '/split-pdf', ['e2e/sample.pdf', 'e2e/sample.pdf'], async () => {
      await page.getByRole('button', { name: /Split all PDFs/ }).click()
    })

    // The chip states how many files it is about to carry, and that number is
    // the thing to hold the result against.
    //
    // This used to count `.fileItem` on the screen being left behind and expect
    // the same count afterwards. That number is not a property of this feature:
    // the success screen shows no queue at all, so it was usually 0, and
    // whichever way it fell the assertion could not tell carrying one file from
    // carrying all of them. Comparing against the advertised count fails if even
    // one file is dropped, which is the bug this is here to catch.
    const label = await chip(page).first().textContent()
    const advertised = Number(label?.match(/(\d+)/)?.[1])
    expect(advertised).toBeGreaterThan(1)

    await chip(page).first().click()
    await expect(page).toHaveURL(/\/compress-pdf/)
    // Carrying only the first would have quietly compressed one file out of
    // several while the button said "Compress all N files".
    await expect(page.locator('.fileItem')).toHaveCount(advertised)
  })
})

test.describe('the row describes the output of the tool on screen', () => {
  test('not the output of whatever the user did before', async ({ page }) => {
    // Compress, then merge. Before this was fixed the merge screen read the
    // compress output left in the store, so the row offered actions for the
    // wrong file.
    await runTool(page, '/compress-pdf', 'e2e/sample.pdf', async () => {
      await page.getByRole('button', { name: /^Compress/ }).first().click()
    })
    await expect(chip(page).first()).toBeVisible()

    await runTool(page, '/merge-pdf', ['e2e/sample.pdf', 'e2e/sample.pdf'], async () => {
      await page.getByRole('button', { name: /Merge PDFs/ }).click()
    })
    await expect(chip(page).first()).toBeVisible()

    // Merging leads with splitting; a stale compress reading would not.
    const labels = await chip(page).allTextContents()
    expect(labels[0]).toMatch(/Split/i)
  })
})
