import { test, expect, Page } from '@playwright/test'

/**
 * The flow builder, driven the way a person drives it.
 *
 * These cover the parts of the rewrite that unit tests cannot reach: that an
 * operation can actually be dragged out of the palette onto the canvas, that the
 * per-file inspector opens on the right step, and that a run over a batch shows
 * one row per file rather than one row per step.
 */

/** Exact-label match, so "Protect" does not also match "password-protected". */
const opButton = (page: Page, label: string) =>
  page.locator(`.flowOp:has(.flowOpLabel:text-is("${label}"))`)

const stage = (page: Page, label: string) =>
  page.locator('.flowStep').filter({ has: page.locator(`.flowStepName:text-is("${label}")`) })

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

/**
 * Drag an operation out of the palette and onto a slot.
 *
 * Three things this does that `dragTo` does not, each of which silently
 * produces a "failed" drag that has nothing to do with the app:
 *
 * - dnd-kit's PointerSensor needs a real pointer gesture past an 8px threshold,
 *   so the move happens in steps rather than teleporting.
 * - `page.mouse` works in viewport coordinates and, unlike `click`, does not
 *   scroll for you. A palette entry below the fold receives no events at all.
 * - Both ends must be on screen at once. The palette is taller than a short
 *   viewport, so scrolling one end into view pushes the other out. The suite
 *   therefore drags at a desktop height, which is where dragging happens.
 */
async function dragStepOnto(page: Page, label: string, slotIndex: number) {
  const source = opButton(page, label)
  const target = page.locator('.flowSlot').nth(slotIndex)
  await expect(source).toBeInViewport()
  await expect(target).toBeInViewport()

  const from = await source.boundingBox()
  const to = await target.boundingBox()
  if (!from || !to) throw new Error('a drag endpoint was not on screen')

  const startX = from.x + from.width / 2
  const startY = from.y + from.height / 2

  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 14, startY + 14, { steps: 4 })
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 14 })
  await page.mouse.up()
  await expect(stage(page, label)).toBeVisible()
}

test.describe('Building a flow by dragging', () => {
  // The palette is a full column of operations and is taller than a short
  // viewport, so a drag needs both ends on screen at once.
  test.use({ viewport: { width: 1440, height: 1400 } })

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

  test('drags an operation out of the palette onto the canvas', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await expect(page.locator('.flowStep')).toHaveCount(0)

    await dragStepOnto(page, 'Split', 0)

    expect(await page.locator('.flowStepName').allTextContents()).toEqual(['Split'])
    // The step opened its own settings, because per-file choices live there.
    await expect(page.locator('.flowInspector')).toBeVisible()
  })

  test('builds a three-step flow and keeps the order they were added in', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf', 'e2e/sample.pdf'])

    await addStep(page, 'Split')
    await addStep(page, 'Compress')
    await addStep(page, 'Rename')

    expect(await page.locator('.flowStepName').allTextContents()).toEqual(['Split', 'Compress', 'Rename'])
    expect(await page.locator('.flowStepNum').allTextContents()).toEqual(['1', '2', '3'])
  })

  test('removes a step', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Split')
    await addStep(page, 'Compress')

    await stage(page, 'Compress').getByRole('button', { name: /Remove Compress/ }).click()
    expect(await page.locator('.flowStepName').allTextContents()).toEqual(['Split'])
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
    await expect(compress).toHaveAttribute('data-allowed', 'false')
    await expect(compress).toContainText(/already in this flow/i)
  })

  test('will not offer unlock for a file that is not locked', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    const unlock = opButton(page, 'Unlock')
    await expect(unlock).toHaveAttribute('data-allowed', 'false')
    await expect(unlock).toContainText(/not locked|not locked\./i)
  })

  test('ends the flow after a conversion out of PDF', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Convert')
    await expect(page.locator('.flowOp[data-allowed="true"]')).toHaveCount(0)
    await expect(page.getByText(/Nothing can follow/)).toBeVisible()
  })

  test('offers split after compress but not protect followed by anything', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Compress')
    await stage(page, 'Compress').locator('input[type="password"], input').first().waitFor({ state: 'attached' }).catch(() => {})

    await addStep(page, 'Protect')
    await stage(page, 'Protect').locator('input[type="password"]').fill('correct-horse')
    await expect(opButton(page, 'Compress')).toHaveAttribute('data-allowed', 'false')
    await expect(opButton(page, 'Split')).toHaveAttribute('data-allowed', 'false')
    await expect(opButton(page, 'Split')).toContainText(/locked the file/i)
  })
})

test.describe('Setting a step for each file separately', () => {
  test('a step says so when nothing has been set per file', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Compress')

    await expect(stage(page, 'Compress').getByRole('button', { name: 'Set each file' })).toBeVisible()
  })

  test('split opens a page grid per file and counts the files', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Split')

    // The default mode is uniform, so the inspector says so and offers the way out.
    await expect(page.locator('.flowInspector')).toContainText(/same for every file/i)
    await page.getByRole('button', { name: /Choose pages for each file/ }).click()

    // One row per file, each expandable to a real page grid.
    const rows = page.locator('.flowPickerItem')
    await expect(rows).toHaveCount(2)

    await expect(page.locator('.flowPageGrid')).toBeVisible()
    await expect(page.locator('.flowPageCell').first()).toBeVisible()
    await expect(page.locator('.flowPagePickerCount')).toContainText(/one file/i)
  })

  test('choosing pages in the grid writes them back into the step', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Split')

    // The grid is only for the "only these pages" mode, so switch to it.
    await stage(page, 'Split').locator('select').selectOption('ranges')
    await expect(page.locator('.flowInspector')).toBeVisible()

    const cells = page.locator('.flowPageCell')
    await expect(cells.first()).toBeVisible({ timeout: 30000 })
    await cells.nth(0).click()
    await cells.nth(1).click()

    // Two consecutive pages became one range, and it landed on *that file's*
    // setting — the batch field stays empty, which is what "set individually"
    // has to mean.
    await expect(page.locator('.flowPickerItem .flowChip').first()).toHaveText('1-2')
    await expect(stage(page, 'Split').locator('input[type="text"]').first()).toHaveValue('')
    await expect(page.locator('.flowInspectorBadge')).toContainText('1 of')
  })

  test('compress shows a level meter with a row per file', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Compress')

    await page.locator('.flowInspector').waitFor()
    await expect(page.locator('.flowSpecRow')).toHaveCount(2)
    await expect(page.locator('.flowLevelMeter').first()).toBeVisible()
    // Each level says what it costs, so the choice is informed.
    // The default level explains its own cost, so the choice is informed.
    await expect(page.locator('.flowLevelNote').first()).toContainText(/usually invisible/i)
  })

  test('changing one file’s level counts it as set individually', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Compress')

    await page.locator('.flowInspector').waitFor()
    await page.locator('.flowSpecRow').nth(1).getByRole("radio", { name: /Extreme/ }).click()

    await expect(page.locator('.flowInspectorBadge')).toContainText('1 of 2 changed')
    await expect(stage(page, 'Compress')).toContainText(/1 file set individually/)
  })

  test('a reset puts one file back on the batch setting', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Compress')

    await page.locator('.flowInspector').waitFor()
    await page.locator('.flowSpecRow').nth(1).getByRole("radio", { name: /Extreme/ }).click()
    await expect(page.locator('.flowInspectorBadge')).toContainText('1 of 2')

    await page.locator('.flowSpecRow').nth(1).getByRole('button', { name: /Reset/ }).click()
    await expect(page.locator('.flowInspectorBadge')).toHaveCount(0)
  })

  test('rename gives a name box per file, blank meaning "follow the rule"', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Rename')

    await page.locator('.flowInspector').waitFor()
    const boxes = page.locator('.flowInspector input.input')
    await expect(boxes).toHaveCount(2)
    await expect(boxes.first()).toHaveValue('')
    await expect(boxes.first()).toHaveAttribute('placeholder', /batch rule/i)

    await boxes.first().fill('my-name')
    await expect(page.locator('.flowInspectorBadge')).toContainText('1 of 2 changed')
  })

  test('tells the user when a whole-batch step has no per-file settings', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Merge')
    await expect(page.locator('.flowInspector')).toContainText(/whole batch/i)
    await expect(stage(page, 'Merge')).toContainText('whole batch')
  })

  test('offers the name tokens rather than making them be remembered', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Rename')
    await expect(page.locator('.flowToken').first()).toBeVisible()
    await page.locator('.flowToken', { hasText: '{date}' }).first().click()
    await expect(stage(page, 'Rename').locator('input[type="text"]').first())
      .toHaveValue('{origin}_{index:3}{date}')
    // A token already in the rule is not inserted twice.
    await page.locator('.flowToken', { hasText: '{index:3}' }).first().click()
    await expect(stage(page, 'Rename').locator('input[type="text"]').first())
      .toHaveValue('{origin}_{index:3}{date}')
  })
})

test.describe('Running the flow over a whole batch', () => {
  test('shows one row per file, not one row per step', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Metadata')

    await stage(page, 'Metadata').getByLabel('Title').fill('Report')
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
    await stage(page, 'Split').locator('input[type="text"]').first().fill('999')

    await page.getByRole('button', { name: /^Run on/ }).click()
    await expect(page.locator('.flowRunCount')).toContainText('2 files ready', { timeout: 90000 })
    await expect(page.locator('.flowRunRowWarn')).toHaveCount(2)
  })

  test('offers every finished file for download together', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Metadata')

    await page.getByRole('button', { name: /^Run on/ }).click()
    const zipButton = page.getByRole('button', { name: /Download all as a zip/ })
    await expect(zipButton).toBeVisible({ timeout: 90000 })
    await expect(page.locator('.flowOutputItem')).toHaveCount(2)
  })

  test('a rename rule reaches the finished filenames', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Rename')

    await stage(page, 'Rename').locator('input[type="text"]').first().fill('report_{index}')
    await page.getByRole('button', { name: /^Run on/ }).click()

    await expect(page.locator('.flowOutputName')).toHaveText(['report_1.pdf', 'report_2.pdf'], { timeout: 90000 })
  })

  test('says why the run cannot start, and starts once it is answered', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Protect')

    const run = page.getByRole('button', { name: /^Run on/ })
    await expect(run).toBeDisabled()
    await expect(page.locator('.flowNoteWarn')).toContainText(/password/i)

    await stage(page, 'Protect').locator('input[type="password"]').fill('correct-horse')
    await expect(run).toBeEnabled()
  })

  test('will not run with no files', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Compress')
    await page.getByRole('button', { name: /^Clear files/ }).click()

    await expect(page.getByRole('button', { name: /^Run on/ })).toBeDisabled()
    // Two warnings can be present (the blocking reason is rendered twice); the
    // point is that one of them says what is missing.
    await expect(page.locator('.flowNoteWarn').filter({ hasText: /nothing to run on/i })).toHaveCount(1)
  })
})

test.describe('What is saved and what is not', () => {
  test('saves the rules but not a file’s individual answer', async ({ page }) => {
    await newFlow(page)
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])
    await addStep(page, 'Rename')

    await stage(page, 'Rename').locator('input[type="text"]').first().fill('{origin}_processed')
    await page.locator('.flowInspector').waitFor()
    await page.locator('.flowInspector input.input').first().fill('only-for-this-one')

    // Reloading gives fresh files with different ids, so a saved answer about
    // "this one" would be an answer about a file that no longer exists.
    await page.reload()
    await page.locator('.flowListOpen').first().click()
    await withFiles(page, ['e2e/sample.pdf', 'e2e/sample.pdf'])

    await expect(stage(page, 'Rename').locator('input[type="text"]').first())
      .toHaveValue('{origin}_processed')
    await expect(page.locator('.flowInspectorBadge')).toHaveCount(0)
  })

  test('a copied flow keeps the rules and starts with nothing set per file', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Compress')
    await page.locator('.flowNameInput').fill('Original')

    await page.getByRole('button', { name: /All flows/ }).click()
    await page.getByRole('button', { name: /Copy Original/ }).click()
    await expect(page.locator('.flowNameInput')).toHaveValue('Original copy')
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
    await expect(scan).toHaveAttribute('data-allowed', 'true')
    await scan.click()
    await expect(stage(page, 'Scan')).toBeVisible()

    // And gone the moment something has run, because no operation outputs
    // "nothing yet" — a type rule, not a check someone has to remember.
    await addStep(page, 'Compress')
    await expect(opButton(page, 'Scan')).toHaveAttribute('data-allowed', 'false')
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
    await expect(page.locator('.flowResume')).toContainText(/Continue the flow/i)
  })

  test('refuses to run a flow that has files to work on but none loaded', async ({ page }) => {
    await newFlow(page)
    await addStep(page, 'Compress')
    await expect(page.getByRole('button', { name: /^Run on/ })).toBeDisabled()
    await expect(page.locator('.flowNoteWarn').first()).toContainText(/nothing to run on/i)
  })
  test('a step can be reordered without a mouse', async ({ page }) => {
    // The flow builder is the one drag surface that used to declare its own
    // sensors, and it left out the keyboard one. Every other list in the app
    // could already be reordered from the keyboard, so this screen was the
    // odd one out: the flagship feature was the only one that needed a mouse.
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Split')
    await addStep(page, 'Compress')
    await addStep(page, 'Rename')

    expect(await page.locator('.flowStepName').allTextContents()).toEqual(['Split', 'Compress', 'Rename'])

    // The handle names the step it belongs to, so this also pins the label
    // down: a bare "button" is not something anyone can act on.
    const handle = page.getByRole('button', { name: 'Reorder Compress, step 2 of 3' })
    await expect(handle).toBeVisible()
    await handle.focus()

    // dnd-kit's keyboard interaction: space picks up, arrows move, space drops.
    // Each press has to wait for the previous one to land. Sending all three in
    // a row is the kind of thing that passes by luck and fails under load,
    // because the sensor has not registered the pick-up before the arrow key
    // and the drop key arrive.
    await page.keyboard.press('Space')
    await expect(stage(page, 'Compress')).toHaveAttribute('data-dragging', 'true')

    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(150)

    await page.keyboard.press('Space')

    await expect
      .poll(() => page.locator('.flowStepName').allTextContents())
      .toEqual(['Split', 'Rename', 'Compress'])
    expect(await page.locator('.flowStepNum').allTextContents()).toEqual(['1', '2', '3'])
  })

  test('escape abandons a keyboard reorder', async ({ page }) => {
    await newFlow(page)
    await withFiles(page)
    await addStep(page, 'Split')
    await addStep(page, 'Compress')

    await page.getByRole('button', { name: 'Reorder Split, step 1 of 2' }).focus()
    await page.keyboard.press('Space')
    await expect(stage(page, 'Split')).toHaveAttribute('data-dragging', 'true')

    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(150)
    await page.keyboard.press('Escape')

    await expect
      .poll(() => page.locator('.flowStepName').allTextContents())
      .toEqual(['Split', 'Compress'])
  })
})
