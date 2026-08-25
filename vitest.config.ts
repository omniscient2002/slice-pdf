import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    setupFiles: ['./src/test-setup.ts'],
  },
  resolve: {
    // The app runs in the browser and calls mammoth with `{ arrayBuffer }`,
    // which only the browser build supports. Alias it in tests so the same
    // call path is exercised under Node.
    alias: {
      mammoth: 'mammoth/mammoth.browser.js',
    },
  },
})