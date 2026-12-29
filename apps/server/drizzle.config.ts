import { defineConfig } from 'drizzle-kit'

// `pnpm --filter @let-there-be/server migration` writes the next migration from the schema.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './migrations',
  casing: 'snake_case',
})
