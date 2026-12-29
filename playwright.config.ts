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
    // Debian's own. In CI the one that Playwright brings, always of the same version.
    launchOptions: process.env.CI ? {} : { executablePath: '/usr/bin/chromium' },
  },
  projects: [1024, 1440].map((width) => ({
    name: `chromium-${String(width)}`,
    use: { viewport: { width, height: 900 } },
  })),
})
