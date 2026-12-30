import { defineConfig } from 'vitest/config'

/** Against real programs in Docker. Slow and with downloads, so not part of `pnpm check`. */
export default defineConfig({
  test: {
    include: ['{apps,packages}/**/src/**/*.real.ts'],
    // A backup of a whole machine and its return take minutes on a slow disk.
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
})
