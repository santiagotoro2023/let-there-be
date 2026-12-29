import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['{apps,packages}/**/src/**/*.test.{ts,tsx}'],
    // Passwords are hashed at full strength, which is slow on purpose. Busy machines need longer.
    testTimeout: 20_000,
  },
})
