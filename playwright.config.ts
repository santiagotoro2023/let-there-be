import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/build.ts',
  fullyParallel: true,
  forbidOnly: true,
  reporter: 'list',
  workers: 3,
  use: {
    actionTimeout: 10_000,
    launchOptions: { executablePath: '/usr/bin/chromium' },
  },
  projects: [1024, 1440].map((width) => ({
    name: `chromium-${String(width)}`,
    use: { viewport: { width, height: 900 } },
  })),
})
