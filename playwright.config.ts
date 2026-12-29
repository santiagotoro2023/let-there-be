import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: true,
  reporter: 'list',
  use: {
    actionTimeout: 10_000,
    baseURL: 'http://localhost:5173',
    launchOptions: { executablePath: '/usr/bin/chromium' },
  },
  projects: [1024, 1440].map((width) => ({
    name: `chromium-${String(width)}`,
    use: { viewport: { width, height: 900 } },
  })),
  webServer: { command: 'pnpm dev', url: 'http://localhost:5173', reuseExistingServer: true },
})
