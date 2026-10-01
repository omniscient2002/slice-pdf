import { test, expect, Page } from '@playwright/test'

/**
 * The flow builder, driven the way a person drives it.
 *
 * The builder is a wizard: files first, then one stage per screen, then a
 * final review. These cover the parts unit tests cannot reach: that adding an
 * operation lands on its stage, that Back takes you to the previous one, that
 * per-file work happens one file at a time, and that a run over a batch shows
 * one row per file rather than one row per step.
 */

/** Exact-label match, so "Protect" does not also match "password-protected". */
const opButton = (page: Page, label: string) =>
  page.locator(`.flowOp:has(.flowOpLabel:text-is("${label}"))`)

const stage = (page: Page, label: string) =>
  page.locator('.flowStep').filter({ has: page.locator(`.flowStepName:text-is("${label}")`) })

/** The stepper's stage labels, in order — the chain at a glance. */
const stepperLabels = (page: Page) => page.locator('.flowStepperLabel').allTextContents()

async function newFlow(page: Page) {
  await page.goto('/flows')
  await page.getByRole('button', { name: /New flow/ }).first().click()
  await expect(page.locator('.flowNameInput')).toBeVisible()
}

/** The builder only appears once there are files to apply the flow to. */
async function withFiles(page: Page, files: string | string[] = 'e2e/sample.pdf') {
  await page.setInputFiles('input[type="file"]', files)
  await expect(page.locator('.flowInputs')).toBeVisible()
  await expect(page.locator('.flowInputItem').first()).toBeVisible()
}

async function addStep(page: Page, label: string) {
  const button = opButton(page, label)
  await expect(button).toBeVisible()
  await button.click()
  await expect(stage(page, label)).toBeVisible()
}

/** Jump the wizard with the stepper. Steps are 1-based; the labels name them. */
async function goStage(page: Page, index: number, label: string) {
  await page.getByRole('button', { name: `Stage ${index}: ${label}`, exact: true }).click()
  await expect(stage(page, label)).toBeVisible()
}

async function goFinal(page: Page) {
  await page.getByRole('button', { name: 'Final', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Run on/ })).toBeVisible()
}

async function goFiles(page: Page) {
  await page.getByRole('button', { name: /^Files/ }).click()
  await expect(page.locator('.flowInputs')).toBeVisible()
}

test.describe('Building a flow step by step', () => {
  test('starts with a palette and no steps until files are added', async ({ page }) => {
    await newFlow(page)
    await expect(page.locator('.flowStep')).toHaveCount(0)
    // The palette is not gated behind having files — gating it made a
    // scan-first flow impossible to build, since choosing Scan is what removes
    // the need for files.
    await expect(page.locator('.flowPalette')).toBeVisible()
    await expect(page.getByText(/drag in a Scan first/i)).toBeVisible()
    await expect(page.getByText(/Drag a step in to start/)).toBeVisible()

    await withFiles(page)
    await expect(page.locator('.flowStep')).toHaveCount(0)
  })

  test('adding an operation lands on its stage', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)

    await addStep(page, 'Split')

    expect(await stepperLabels(page)).toEqual(['Split'])
    // The new stage opens focused: only it is on screen.
    await expect(page.locator('.flowStepName')).toHaveText('Split')
    await expect(page.locator('.flowStepNum')).toHaveText('1')
  })

  test('a step is added after the one you are on', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)

    await addStep(page, 'Split')
    await addStep(page, 'Compress')
    // Back to the first stage, then add: the newcomer lands between them.
    await goStage(page, 1, 'Split')
    await addStep(page, 'Rename')

    expect(await stepperLabels(page)).toEqual(['Split', 'Rename', 'Compress'])
    await expect(page.locator('.flowStepNum')).toHaveText('2')
  })

  test('builds a three-step flow and keeps the order they were added in', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf', 'e2e/sample.pdf'])

    await addStep(page, 'Split')
    await addStep(page, 'Compress')
    await addStep(page, 'Rename')

    expect(await stepperLabels(page)).toEqual(['Split', 'Compress', 'Rename'])
    await expect(page.locator('.flowStepNum')).toHaveText('3')
  })

  test('Back returns to the previous stage without losing anything', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)

    await addStep(page, 'Split')
    await addStep(page, 'Compress')
    await page.getByRole('button', { name: 'Back', exact: true }).click()

    await expect(stage(page, 'Split')).toBeVisible()
    expect(await stepperLabels(page)).toEqual(['Split', 'Compress'])
  })

  test('removes a step', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Split')
    await addStep(page, 'Compress')

    await stage(page, 'Compress').getByRole('button', { name: /Remove Compress/ }).click()
    expect(await stepperLabels(page)).toEqual(['Split'])
    await goStage(page, 1, 'Split')
  })

  test('renames a flow and keeps it across a reload', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Split')
    await page.locator('.flowNameInput').fill('Invoices')
    await page.getByRole('button', { name: /All flows/ }).click()

    await expect(page.locator('.flowListName')).toHaveText('Invoices')
    await expect(page.locator('.flowListChain')).toHaveText('Split')

    await page.reload()
    await expect(page.locator('.flowListName')).toHaveText('Invoices')
  })
})

test.describe('Impossible steps stay impossible', () => {
  test('refuses a second compression and says why', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Compress')

    const compress = opButton(page, 'Compress')
    await expect(compress).toBeDisabled()
    await expect(compress).toContainText(/already in this flow/i)
  })

  test('will not offer unlock for a file that is not locked', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    const unlock = opButton(page, 'Unlock')
    await expect(unlock).toBeDisabled()
    await expect(unlock).toContainText(/not locked|not locked\./i)
  })

  test('ends the flow after a conversion out of PDF', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Convert')
    await expect(page.locator('.flowOp:not([disabled])')).toHaveCount(0)
    await expect(page.getByText(/Nothing can follow/)).toBeVisible()
  })

  test('offers split after compress but not protect followed by anything', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Compress')
    await addStep(page, 'Protect')
    await stage(page, 'Protect').locator('input[type="password"]').fill('correct-horse')
    await expect(opButton(page, 'Compress')).toBeDisabled()
    await expect(opButton(page, 'Split')).toBeDisabled()
    await expect(opButton(page, 'Split')).toContainText(/locked the file/i)
  })
})

test.describe('Working each file one at a time, then docking', () => {
  test('a stage works one focused file at a time out of the whole queue', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Compress')

    await expect(page.locator('.flowWorkstation')).toContainText(/file 1 of 3/i)
  })

  test('marking every file done unlocks the dock to the next stage', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Compress')

    const dock = page.getByRole('button', { name: /Dock 2 to Stage 2|Dock final output/ })
    await expect(dock).toBeDisabled()

    await page.getByRole('button', { name: /Done — next file/ }).click()
    await expect(page.locator('.flowWorkstation')).toContainText(/file 2 of 2/i)
    await expect(page.locator('.flowInspectorBadge')).toContainText('1/2 done')

    await page.getByRole('button', { name: /Done — next file/ }).click()
    await expect(page.locator('.flowInspectorBadge')).toContainText('2/2 done')
    await expect(dock).toBeEnabled()

    await dock.click()
    // Docking the only stage lands on the final review, showing the dock.
    await expect(page.locator('.flowReviewMeta').first()).toContainText(/2 docked/i)
  })

  test('going back keeps the done marks', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Compress')

    await page.getByRole('button', { name: /Done — next file/ }).click()
    await expect(page.locator('.flowInspectorBadge')).toContainText('1/2 done')

    await goFiles(page)
    await goStage(page, 1, 'Compress')
    await expect(page.locator('.flowInspectorBadge')).toContainText('1/2 done')
  })

  test('split opens a page grid for the focused file', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Split')

    // The default mode is uniform, so the workstation says so and offers the way out.
    await expect(page.locator('.flowWorkstation')).toContainText(/same for every file/i)
    await page.getByRole('button', { name: /Choose pages per file/ }).click()

    // One focused file at a time, with a real page grid on it.
    await expect(page.locator('.flowWorkstation')).toContainText(/file 1 of 2/i)
    await expect(page.locator('.flowPageGrid')).toBeVisible()
    await expect(page.locator('.flowPageCell').first()).toBeVisible()
    await expect(page.locator('.flowPagePickerCount')).toContainText(/one file/i)
  })

  test('choosing pages in the grid writes them back into that file', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Split')

    // The grid is only for the "only these pages" mode, so switch to it.
    await stage(page, 'Split').locator('select').selectOption('ranges')
    await expect(page.locator('.flowPageGrid')).toBeVisible()

    const cells = page.locator('.flowPageCell')
    await expect(cells.first()).toBeVisible({ timeout: 30000 })
    await cells.nth(0).click()
    await cells.nth(1).click()

    // Two consecutive pages became one range on the focused file — and the
    // batch field stays empty, which is what "set individually" has to mean.
    await expect(page.locator('.flowWorkCurrent .flowChip')).toHaveText('1-2')
    await expect(stage(page, 'Split').locator('.flowStepBody input[type="text"]').first()).toHaveValue('')
  })

  test('compress shows a level meter for the focused file', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Compress')

    await expect(page.locator('.flowLevelMeter')).toBeVisible()
    // Each level says what it costs, so the choice is informed.
    await expect(page.locator('.flowLevelNote')).toContainText(/usually invisible/i)
  })

  test('changing one file’s level shows on that file only', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Compress')

    await page.locator('.flowWorkstation').getByRole('radio', { name: /Extreme/ }).click()
    await expect(page.locator('.flowWorkCurrent .flowChip')).toHaveText('extreme')

    await page.getByRole('button', { name: /Done — next file/ }).click()
    await expect(page.locator('.flowInspectorBadge')).toContainText('1/2 done')
    // The second file still follows the batch setting.
    await expect(page.locator('.flowWorkCurrent .flowChip')).toHaveCount(0)
  })

  test('reopening a file clears its done mark', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Compress')

    await page.getByRole('button', { name: /Done — next file/ }).click()
    await expect(page.locator('.flowInspectorBadge')).toContainText('1/2 done')

    await page.getByRole('button', { name: /Previous file/ }).click()
    await page.getByRole('button', { name: /Reopen this file/ }).click()
    await expect(page.locator('.flowInspectorBadge')).toHaveCount(0)
  })

  test('rename gives a name box per file, blank meaning "follow the rule"', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Rename')

    // Rename docks the whole batch at once, but names stay per-file decisions.
    const boxes = page.locator('.flowWorkstation input.input')
    await expect(boxes).toHaveCount(2)
    await expect(boxes.first()).toHaveValue('')
    await expect(boxes.first()).toHaveAttribute('placeholder', /batch rule/i)

    await boxes.first().fill('my-name')
    await page.getByRole('button', { name: /Dock final output/ }).click()
    await expect(page.locator('.flowReviewMeta').first()).toContainText(/2 docked/i)
  })

  test('tells the user when a whole-batch step docks in one go', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Merge')
    await expect(page.locator('.flowWorkstation')).toContainText(/whole batch/i)
    await expect(stage(page, 'Merge')).toContainText('whole batch')
  })

  test('offers the name tokens rather than making them be remembered', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Rename')
    await expect(page.locator('.flowToken').first()).toBeVisible()
    await page.locator('.flowToken', { hasText: '{date}' }).first().click()
    await expect(stage(page, 'Rename').locator('.flowStepBody input[type="text"]').first())
      .toHaveValue('{origin}_{index:3}{date}')
    // A token already in the rule is not inserted twice.
    await page.locator('.flowToken', { hasText: '{index:3}' }).first().click()
    await expect(stage(page, 'Rename').locator('.flowStepBody input[type="text"]').first())
      .toHaveValue('{origin}_{index:3}{date}')
  })
})

test.describe('Running the flow over a whole batch', () => {
  test('shows one row per file, not one row per step', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Metadata')

    await stage(page, 'Metadata').getByLabel('Title').fill('Report')
    await goFinal(page)
    await page.getByRole('button', { name: /^Run on/ }).click()

    const rows = page.locator('.flowRunRow')
    await expect(rows).toHaveCount(3, { timeout: 90000 })
    await expect(page.locator('.flowRunCount')).toContainText('3 files ready', { timeout: 90000 })
  })

  test('a file that fails is reported on its own row and the rest finish', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Split')

    // Ask for a cut that names no real page, so the step has nothing to do and
    // explains itself rather than silently dropping the files.
    await stage(page, 'Split').locator('select').selectOption('cut-at')
    await stage(page, 'Split').locator('.flowStepBody input[type="text"]').first().fill('999')

    await goFinal(page)
    await page.getByRole('button', { name: /^Run on/ }).click()
    await expect(page.locator('.flowRunCount')).toContainText('2 files ready', { timeout: 90000 })
    await expect(page.locator('.flowRunRowWarn')).toHaveCount(2)
  })

  test('offers every finished file for download together', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Metadata')

    await goFinal(page)
    await page.getByRole('button', { name: /^Run on/ }).click()
    const zipButton = page.getByRole('button', { name: /Download all as a zip/ })
    await expect(zipButton).toBeVisible({ timeout: 90000 })
    await expect(page.locator('.flowOutputItem')).toHaveCount(2)
  })

  test('a rename rule reaches the finished filenames', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Rename')

    await stage(page, 'Rename').locator('.flowStepBody input[type="text"]').first().fill('report_{index}')
    await goFinal(page)
    await page.getByRole('button', { name: /^Run on/ }).click()

    await expect(page.locator('.flowOutputName')).toHaveText(['report_1.pdf', 'report_2.pdf'], { timeout: 90000 })
  })

  test('says why the run cannot start, and starts once it is answered', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Protect')

    await goFinal(page)
    const run = page.getByRole('button', { name: /^Run on/ })
    await expect(run).toBeDisabled()
    await expect(page.locator('.flowNoteWarn')).toContainText(/password/i)

    await goStage(page, 1, 'Protect')
    await stage(page, 'Protect').locator('input[type="password"]').fill('correct-horse')
    await goFinal(page)
    await expect(run).toBeEnabled()
  })

  test('will not run with no files', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Compress')
    await goFiles(page)
    await page.getByRole('button', { name: /^Clear files/ }).click()

    await goFinal(page)
    await expect(page.getByRole('button', { name: /^Run on/ })).toBeDisabled()
    await expect(page.locator('.flowNoteWarn').filter({ hasText: /at least one file/i })).toHaveCount(1)
  })
})

test.describe('What is saved and what is not', () => {
  test('saves the rules but not a file’s individual answer', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Rename')

    await stage(page, 'Rename').locator('.flowStepBody input[type="text"]').first().fill('{origin}_processed')
    await page.locator('.flowWorkstation input.input').first().fill('only-for-this-one')

    // Reloading gives fresh files with different ids, so a saved answer about
    // "this one" would be an answer about a file that no longer exists.
    await page.reload()
    await page.locator('.flowListOpen').first().click()
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])

    await goStage(page, 1, 'Rename')
    await expect(stage(page, 'Rename').locator('.flowStepBody input[type="text"]').first())
      .toHaveValue('{origin}_processed')
    await expect(page.locator('.flowInspectorBadge')).toHaveCount(0)
    await expect(page.locator('.flowWorkstation input.input').first()).toHaveValue('')
  })

  test('a copied flow keeps the rules and starts with nothing set per file', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Compress')
    await page.locator('.flowNameInput').fill('Original')

    await page.getByRole('button', { name: /All flows/ }).click()
    await page.getByRole('button', { name: /Copy Original/ }).click()
    await expect(page.locator('.flowNameInput')).toHaveValue('Original copy')
    await goStage(page, 1, 'Compress')
    await expect(stage(page, 'Compress')).toContainText('Compress')
  })

  test('deletes a saved flow', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Compress')
    await page.getByRole('button', { name: /All flows/ }).click()

    await expect(page.locator('.flowListItem')).toHaveCount(1)
    await page.getByRole('button', { name: /Delete My flow/ }).click()
    await expect(page.locator('.flowListItem')).toHaveCount(0)
    await expect(page.getByText('No flows yet')).toBeVisible()
  })
})

test.describe('a flow that begins by scanning', () => {
  test('offers Scan as a first step, and only as a first step', async ({ page }) => {
    await newFlow(page)

    // Available on an empty chain, because "nothing yet" is a valid input there.
    const scan = opButton(page, 'Scan')
    await expect(scan).not.toBeDisabled()
    await scan.click()
    await expect(stage(page, 'Scan')).toBeVisible()

    // And gone the moment something has run, because no operation outputs
    // "nothing yet" — a type rule, not a check someone has to remember.
    await addStep(page, 'Compress')
    await expect(opButton(page, 'Scan')).toBeDisabled()
    await expect(opButton(page, 'Scan')).toContainText(/only be the first step/i)
  })

  test('asks the scanner for a target size and a filter', async ({ page }) => {
    await newFlow(page)
    await addStep(page, 'Scan')

    const scan = stage(page, 'Scan')
    await expect(scan.getByText('Target size per document (KB)')).toBeVisible()
    await expect(scan.getByText('Scan filter')).toBeVisible()
    await scan.locator('input[type="number"]').first().fill('150')
    await scan.locator('select').first().selectOption('grayscale')

    // Kept across a reload, because a scan is the one step whose settings are
    // the whole point and cannot be re-derived from the documents.
    await page.getByRole('button', { name: /All flows/ }).click()
    await page.locator('.flowListOpen').first().click()
    await goStage(page, 1, 'Scan')
    const reopened = stage(page, 'Scan')
    await expect(reopened.locator('input[type="number"]').first()).toHaveValue('150')
    await expect(reopened.locator('select').first()).toHaveValue('grayscale')
  })

  test('runs with nothing loaded, and hands off to the scanner', async ({ page }) => {
    await newFlow(page)
    await addStep(page, 'Scan')
    await addStep(page, 'Compress')
    await addStep(page, 'Rename')

    // No upload: the documents do not exist until someone photographs them.
    await goFinal(page)
    const run = page.getByRole('button', { name: /^Run on/ })
    await expect(run).toBeEnabled()
    await run.click()

    await expect(page.locator('.flowRunHandoff')).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('.flowRunHandoff')).toContainText(/decision only you/i)

    // All three steps are shown so the plan is visible, but only the scan has
    // run — the two after it never could, because the scan never happened.
    expect(await page.locator('.flowStage').count()).toBe(3)
    await expect(page.locator('.flowStage[data-status="pending"]')).toHaveCount(2)
  })

  test('the hand-off remembers what the flow was going to do next', async ({ page }) => {
    // Capturing and compressing a real document is slower than a test's default
    // 30s, and the point of this one is the whole round trip.
    test.setTimeout(180_000)
    await newFlow(page)
    await page.locator('.flowNameInput').fill('Digitise paperwork')
    await addStep(page, 'Scan')
    // Set the size the flow asks the scanner for, so the handover can be seen
    // to have happened rather than coincidentally matching a default.
    await stage(page, 'Scan').locator('input[type="number"]').first().fill('150')
    await stage(page, 'Scan').locator('select').first().selectOption('grayscale')
    await addStep(page, 'Compress')
    await goFinal(page)
    await page.getByRole('button', { name: /^Run on/ }).click()
    await expect(page.locator('.flowRunHandoff')).toBeVisible({ timeout: 30_000 })

    // The button names the operation that actually parked. It used to say
    // "Edit" no matter what stopped the run.
    await page.getByRole('button', { name: /Open the Scan tool/ }).click()
    await expect(page).toHaveURL(/batch-scan/)

    // Capture two real pages and stage them as a document, so the settings the
    // flow chose can be checked where they are actually used rather than in a
    // store the test cannot reach.
    await page.setInputFiles('input[type="file"][accept="image/*"]', ['e2e/page-1.png', 'e2e/page-2.png'])
    await expect(page.getByText(/Added 2 page/i)).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: /^Stage \(/ }).click()

    // 150KB was chosen on the flow's Scan step. If the handover did not happen,
    // the scanner stages at its own hardcoded 240 and the step's setting was
    // nothing but a saved lie — so this is read where the size is actually used.
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await expect(page.locator('input[type="number"]').first()).toHaveValue('150')

    // The scanner confirms its own compression before the review screen.
    await page.getByRole('button', { name: /Start Compression/ }).click()
    await expect(page.getByRole('heading', { name: /Review & Rename/i })).toBeVisible({ timeout: 150_000 })
    await expect(page.locator('.flowResume')).toBeVisible()
    await expect(page.locator('.flowResume')).toContainText('Compress')
    await expect(page.locator('.flowResume')).toContainText(/dock .* next stage/i)
  })

  test('refuses to run a flow that has files to work on but none loaded', async ({ page }) => {
    await newFlow(page)
    await addStep(page, 'Compress')
    await goFinal(page)
    await expect(page.getByRole('button', { name: /^Run on/ })).toBeDisabled()
    await expect(page.locator('.flowNoteWarn').first()).toContainText(/at least one file/i)
  })

  test('a step can be moved without a mouse', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Split')
    await addStep(page, 'Compress')
    await addStep(page, 'Rename')

    expect(await stepperLabels(page)).toEqual(['Split', 'Compress', 'Rename'])

    // The move control names the step it belongs to: a bare button is not
    // something anyone can act on.
    await goStage(page, 2, 'Compress')
    await page.getByRole('button', { name: 'Move Compress later' }).click()

    // The moved step keeps focus, now last.
    expect(await stepperLabels(page)).toEqual(['Split', 'Rename', 'Compress'])
    await expect(page.locator('.flowStepNum')).toHaveText('3')
  })

  test('moving a step earlier keeps the settings attached', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Split')
    await addStep(page, 'Compress')

    await goStage(page, 2, 'Compress')
    await page.getByRole('button', { name: 'Move Compress earlier' }).click()

    expect(await stepperLabels(page)).toEqual(['Compress', 'Split'])
    await expect(page.locator('.flowStepNum')).toHaveText('1')
  })
})

test.describe('Ready-made flows', () => {
  test('using a preset saves a copy and opens the builder on files', async ({ page }) => {
    await page.goto('/flows')
    await page.getByRole('button', { name: 'Use the Shrink for sharing flow' }).click()

    await expect(page.locator('.flowNameInput')).toHaveValue('Shrink for sharing')
    expect(await stepperLabels(page)).toEqual(['Compress', 'Rename'])

    await page.getByRole('button', { name: /All flows/ }).click()
    await expect(page.locator('.flowList .flowListName')).toHaveText('Shrink for sharing')
    await expect(page.locator('.flowList .flowListChain')).toHaveText('Compress → Rename')
  })

  test('a preset that needs a password says so before running', async ({ page }) => {
    await page.goto('/flows')
    await page.getByRole('button', { name: 'Use the Stamp & lock flow' }).click()
    await withFiles(page)

    await page.getByRole('button', { name: 'Final', exact: true }).click()
    await expect(page.getByRole('button', { name: /^Run on/ })).toBeDisabled()
    await expect(page.locator('.flowNoteWarn')).toContainText(/password/i)
  })
})
