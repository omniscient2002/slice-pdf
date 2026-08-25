
import { test, expect } from '@playwright/test';

async function checkOverflow(page, name, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.waitForTimeout(400);
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    return {
      html: doc.scrollWidth - doc.clientWidth,
      body: body.scrollWidth - body.clientWidth,
    };
  });
  if (overflow.html > 2 || overflow.body > 2) {
    throw new Error(`Horizontal overflow for ${name} at ${width}px: html=${overflow.html} body=${overflow.body}`);
  }
}

test.describe.parallel('Desktop responsive at key widths', () => {
  test('dashboard 320-1920', async ({ page }) => {
    await page.goto('/');
    for (const w of [320, 390, 768, 1024, 1440, 1920]) {
      await checkOverflow(page, 'dashboard', w);
    }
  });

  test('split tool 320-1920', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-tool-id="split"]').first().click();
    await page.waitForTimeout(600);
    for (const w of [320, 390, 768, 1280, 1920]) {
      await checkOverflow(page, 'split', w);
    }
  });

  test('merge tool 320-1920', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-tool-id="merge"]').first().click();
    await page.waitForTimeout(600);
    for (const w of [320, 768, 1280, 1920]) {
      await checkOverflow(page, 'merge', w);
    }
  });

  test('compress tool 320-1920', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-tool-id="compress"]').first().click();
    await page.waitForTimeout(600);
    for (const w of [320, 768, 1280, 1920]) {
      await checkOverflow(page, 'compress', w);
    }
  });

  test('convert tool 320-1920', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-tool-id="convert"]').first().click();
    await page.waitForTimeout(600);
    for (const w of [320, 768, 1280, 1920]) {
      await checkOverflow(page, 'convert', w);
    }
  });

  test('crop tool 320-1920', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-tool-id="crop"]').first().click();
    await page.waitForTimeout(600);
    for (const w of [320, 768, 1280, 1920]) {
      await checkOverflow(page, 'crop', w);
    }
  });

  test('repair tool 320-1920', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-tool-id="repair"]').first().click();
    await page.waitForTimeout(600);
    for (const w of [320, 768, 1280, 1920]) {
      await checkOverflow(page, 'repair', w);
    }
  });

  test('meta tool 320-1920', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-tool-id="meta"]').first().click();
    await page.waitForTimeout(600);
    for (const w of [320, 768, 1280, 1920]) {
      await checkOverflow(page, 'meta', w);
    }
  });

  test('stamps tool 320-1920', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-tool-id="stamps"]').first().click();
    await page.waitForTimeout(600);
    for (const w of [320, 768, 1280, 1920]) {
      await checkOverflow(page, 'stamps', w);
    }
  });
});
