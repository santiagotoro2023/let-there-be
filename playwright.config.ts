import { defineConfig } from '@playwright/test'

/** At the end of a phase: `scripts/test-browsers.sh`, for Firefox and the engine of Safari. */
const others = process.env.OTHER_BROWSERS === '1'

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
    launchOptions: process.env.CI || others ? {} : { executablePath: '/usr/bin/chromium' },
  },
  projects: others
    ? (['firefox', 'webkit'] as const).map((browserName) => ({
        name: browserName,
        use: { browserName, viewport: { width: 1440, height: 900 } },
      }))
    : [1024, 1440].map((width) => ({
        name: `chromium-${String(width)}`,
        use: { viewport: { width, height: 900 } },
      })),
})
