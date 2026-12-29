import { builtInRoles, languages, zones } from '@let-there-be/shared'
import { sql } from 'drizzle-orm'
import { blob, check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/* Times are UTC in ISO 8601, IDs are UUIDv7 (docs/ARCHITECTURE.md, "Database"). */

export const settings = sqliteTable('settings', {
  key: text().primaryKey(),
  value: text({ mode: 'json' }).notNull(),
})

export const roles = sqliteTable('roles', {
  id: text().primaryKey(),
  /** Empty for the built-in ones: their names are translated. */
  name: text(),
  /** The built-in role it was copied from. Decides what no right covers, like administration. */
  base: text({ enum: builtInRoles }).notNull(),
  factorDemanded: integer({ mode: 'boolean' }).notNull(),
})

export const users = sqliteTable(
  'users',
  {
    id: text().primaryKey(),
    /** What somebody types to sign in. Lower case, so that nobody exists twice. */
    name: text().notNull().unique('users_name'),
    displayName: text().notNull(),
    /** Argon2id. Empty for people who only come through single sign-on. */
    passwordHash: text(),
    roleId: text()
      .notNull()
      .references(() => roles.id),
    state: text({ enum: ['active', 'blocked'] })
      .notNull()
      .default('active'),
    language: text({ enum: languages }).notNull().default('en'),
    createdAt: text().notNull(),
  },
  (table) => [check('users_name_lower', sql`${table.name} = lower(${table.name})`)],
)

const userId = () =>
  text()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' })

export const sessions = sqliteTable(
  'sessions',
  {
    id: text().primaryKey(),
    /** SHA-256 of the token. The token itself is only in the person's browser. */
    tokenHash: text().notNull().unique('sessions_token'),
    userId: userId(),
    /** `code`: the second factor is still missing. `factor`: has to set one up first. */
    stage: text({ enum: ['code', 'factor', 'full'] }).notNull(),
    /** How the person proved who they are. */
    method: text({ enum: ['password', 'password+code', 'passkey', 'sso'] }).notNull(),
    createdAt: text().notNull(),
    lastUsedAt: text().notNull(),
    /** The last proof. For "sign in again". */
    provenAt: text().notNull(),
    device: text().notNull(),
    address: text().notNull(),
    zone: text({ enum: zones }).notNull(),
  },
  (table) => [index('sessions_user').on(table.userId)],
)

export const passkeys = sqliteTable(
  'passkeys',
  {
    /** The ID the authenticator gave it. */
    id: text().primaryKey(),
    userId: userId(),
    name: text().notNull(),
    publicKey: blob({ mode: 'buffer' }).notNull(),
    counter: integer().notNull(),
    transports: text({ mode: 'json' }).$type<string[]>().notNull(),
    createdAt: text().notNull(),
    lastUsedAt: text(),
  },
  (table) => [index('passkeys_user').on(table.userId)],
)

export const totpSecrets = sqliteTable('totp_secrets', {
  userId: userId().primaryKey(),
  secret: blob({ mode: 'buffer' }).notNull(),
  /** False until the first right code: a wrongly scanned picture must lock nobody out. */
  confirmed: integer({ mode: 'boolean' }).notNull(),
  /** The time step of the last code, so that each works once. */
  lastStep: integer().notNull(),
})

export const recoveryCodes = sqliteTable(
  'recovery_codes',
  {
    id: text().primaryKey(),
    userId: userId(),
    codeHash: text().notNull(),
    usedAt: text(),
  },
  (table) => [index('recovery_codes_user').on(table.userId)],
)

/** Wrong attempts, so that a restart does not forget them. */
export const attempts = sqliteTable('attempts', {
  /** What is counted. Hashed: people sometimes type their password into the name field. */
  key: text().primaryKey(),
  count: integer().notNull(),
  firstAt: text().notNull(),
  lastAt: text().notNull(),
})
