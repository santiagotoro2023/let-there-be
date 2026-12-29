import { defineConfig } from 'vitest/config'

/** Against real programs in Docker. Slow and with downloads, so not part of `pnpm check`. */
export default defineConfig({
  test: {
    include: ['{apps,packages}/**/src/**/*.real.ts'],
    testTimeout: 30_000,
    hookTimeout: 180_000,
  },
})
