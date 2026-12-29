import { sql } from 'drizzle-orm'
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/* Times are UTC in ISO 8601, IDs are UUIDv7 (docs/ARCHITECTURE.md, "Database"). */

export const users = sqliteTable(
  'users',
  {
    id: text().primaryKey(),
    /** What somebody types to sign in. Lower case, so that nobody exists twice. */
    name: text().notNull().unique(),
    displayName: text().notNull(),
    /** Argon2id. Empty for people who only come through single sign-on. */
    passwordHash: text(),
    state: text({ enum: ['active', 'blocked'] })
      .notNull()
      .default('active'),
    language: text({ enum: ['en', 'de'] })
      .notNull()
      .default('en'),
    createdAt: text().notNull(),
  },
  (table) => [check('users_name_lower', sql`${table.name} = lower(${table.name})`)],
)

export const sessions = sqliteTable(
  'sessions',
  {
    id: text().primaryKey(),
    /** SHA-256 of the token. The token itself is only in the person's browser. */
    tokenHash: text().notNull().unique(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: text().notNull(),
    lastUsedAt: text().notNull(),
    /** The last time the person proved who they are. For "sign in again". */
    provenAt: text().notNull(),
    /** False while the second factor is still missing. */
    complete: integer({ mode: 'boolean' }).notNull(),
    device: text().notNull(),
    address: text().notNull(),
    zone: text({ enum: ['home', 'vpn', 'internet'] }).notNull(),
  },
  (table) => [index('sessions_user').on(table.userId)],
)
