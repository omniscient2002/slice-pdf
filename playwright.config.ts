import os from 'node:os';
import { defineConfig, devices } from '@playwright/test';

/**
 * This suite is heavy: it decodes PDFs, rasterises pages, runs conversion
 * against xlsx/docx, and measures layout at 17 widths. At Playwright's default
 * of half of all cores the workers starve each other, and a timeout under that
 * contention is indistinguishable from a real failure — it passes when re-run on
 * its own. Sizing workers well below the core count keeps each browser's
 * JavaScript and its PDF decoding from fighting over the same CPU.
 */
const cpus = os.cpus().length;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,

  // Locally too, not just in CI. A first attempt failing on a loaded machine is
  // noise, and noise trains people to ignore red.
  retries: process.env.CI ? 2 : 1,

  workers: process.env.CI ? 1 : Math.max(1, Math.min(4, Math.floor(cpus / 3))),

  // Fixtures are generated, not committed: the image inputs and sample.pdf are
  // written by e2e/fixtures.mjs before any spec runs. Without this, every spec
  // referencing e2e/sample.pdf fails on a clean checkout.
  globalSetup: './e2e/global-setup.ts',

  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'html',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    }
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
  },
});
