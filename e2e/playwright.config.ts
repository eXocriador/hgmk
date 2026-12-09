import { defineConfig } from '@playwright/test';

/**
 * Run only via `e2e/run.sh`, in the Playwright container, in the app
 * container's network namespace: BASE_URL is its http://127.0.0.1:<port>.
 */
export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
  },
});
