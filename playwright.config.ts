import { defineConfig } from '@playwright/test'

/** Not the port of `pnpm dev`, so that both can run side by side. */
const address = 'http://localhost:5174'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: true,
  reporter: 'list',
  workers: 3,
  use: {
    actionTimeout: 10_000,
    baseURL: address,
    launchOptions: { executablePath: '/usr/bin/chromium' },
  },
  projects: [1024, 1440].map((width) => ({
    name: `chromium-${String(width)}`,
    use: { viewport: { width, height: 900 } },
  })),
  // A real build, with the pages under /dev in it: one page is then a few files instead of hundreds.
  webServer: {
    command: 'pnpm --filter ./apps/web run preview:e2e',
    url: address,
    reuseExistingServer: false,
  },
})
