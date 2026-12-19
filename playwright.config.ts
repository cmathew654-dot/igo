import { defineConfig } from '@playwright/test'

// Port 4317 only: 5199 is reserved for Cyril's own preview server.
export default defineConfig({
  testDir: './e2e',
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  reporter: [['list'], ['json', { outputFile: 'qa/out/e2e-results.json' }]],
  use: {
    baseURL: 'http://localhost:4317/',
    browserName: 'chromium',
    reducedMotion: 'reduce',
    acceptDownloads: true,
  },
  webServer: {
    // Locally qa/run-e2e.mjs pre-starts preview on 4317 (Vite 8's CLI refuses a 2nd preview while Cyril's 5199 one runs); CI uses this.
    command: 'pnpm preview --port 4317 --strictPort',
    url: 'http://localhost:4317/',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'tablet', use: { viewport: { width: 1024, height: 768 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 } } },
  ],
})
