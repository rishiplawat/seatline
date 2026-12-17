import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './browser-demo-tests',
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  outputDir: 'test-results/browser-demo',
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report/browser-demo', open: 'never' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:4173/seatline/',
    ...devices['Desktop Chrome'],
    channel: process.env.SEATLINE_BROWSER_CHANNEL || undefined,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command:
      'npm run build:browser-demo && npm run preview -- --mode browser-demo --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173/seatline/',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
