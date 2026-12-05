import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tools/browser',
  timeout: 30000,
  expect: { timeout: 5000 },
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1280, height: 900 }
  },
  webServer: {
    command: 'node tools/serve.mjs',
    port: 4173,
    reuseExistingServer: !process.env.CI,
    timeout: 15000
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium'
      }
    }
  ]
});
