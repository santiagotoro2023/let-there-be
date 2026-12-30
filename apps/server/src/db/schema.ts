import {
  activityPlaces,
  builtInRoles,
  categoryIds,
  errorCodes,
  languages,
  stepStates,
  uploadKinds,
  zones,
  type ActivityEntry,
  chatKinds,
  type ChatMessage,
  type ChatSettings,
  type ChatStep,
  type Preferences,
  type Task,
} from '@let-there-be/shared'
import { sql } from 'drizzle-orm'
import {
  blob,
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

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
    /** Whether they were shown around. It happens once, on whichever device comes first. */
    toured: integer({ mode: 'boolean' }).notNull().default(false),
    createdAt: text().notNull(),
    /** Kept when the sessions are gone. */
    lastSeenAt: text(),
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
    method: text({ enum: ['password', 'password+code', 'passkey', 'sso', 'sso+factor'] }).notNull(),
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

export const groups = sqliteTable('groups', {
  id: text().primaryKey(),
  name: text().notNull().unique('groups_name'),
})

export const groupMembers = sqliteTable(
  'group_members',
  {
    groupId: text()
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    userId: userId(),
  },
  (table) => [
    primaryKey({ columns: [table.groupId, table.userId] }),
    index('group_members_user').on(table.userId),
  ],
)

/** One right for a role, a group or a person: exactly one of the three is set. */
export const grants = sqliteTable(
  'grants',
  {
    id: text().primaryKey(),
    roleId: text().references(() => roles.id, { onDelete: 'cascade' }),
    groupId: text().references(() => groups.id, { onDelete: 'cascade' }),
    userId: text().references(() => users.id, { onDelete: 'cascade' }),
    app: text().notNull(),
    /** Empty: all areas of the app. */
    area: text(),
    /** `see`, `use`, `manage`, or one action of the area. */
    action: text().notNull(),
    /** Empty: all things in the area. Otherwise one VM, tag, folder or library. */
    object: text(),
    effect: text({ enum: ['allow', 'never'] }).notNull(),
  },
  (table) => [
    check(
      'grants_one_holder',
      sql`(${table.roleId} is not null) + (${table.groupId} is not null) + (${table.userId} is not null) = 1`,
    ),
    index('grants_role').on(table.roleId),
    index('grants_group').on(table.groupId),
    index('grants_user').on(table.userId),
  ],
)

export const invitations = sqliteTable('invitations', {
  id: text().primaryKey(),
  tokenHash: text().notNull().unique('invitations_token'),
  displayName: text().notNull(),
  roleId: text()
    .notNull()
    .references(() => roles.id, { onDelete: 'cascade' }),
  groupIds: text({ mode: 'json' }).$type<string[]>().notNull(),
  /** Set for somebody who exists and has lost their way in. */
  userId: text().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: text().notNull(),
  expiresAt: text().notNull(),
  usedAt: text(),
})

/** Somebody else who vouches for people, with OpenID Connect. */
export const identityProviders = sqliteTable('identity_providers', {
  id: text().primaryKey(),
  /** Stands on the button. */
  name: text().notNull(),
  issuer: text().notNull(),
  clientId: text().notNull(),
  clientSecret: blob({ mode: 'buffer' }),
  /** Of the one certificate an admin has confirmed, if no known authority vouches for it. */
  fingerprint: text(),
  /** Whether it asks for a second factor itself. Otherwise we do. */
  secondFactor: integer({ mode: 'boolean' }).notNull(),
  groupsClaim: text(),
  /** The first group somebody is in decides. */
  roleByGroup: text({ mode: 'json' }).$type<{ group: string; roleId: string }[]>().notNull(),
  /** The role of people nobody has invited. Empty: they are refused. */
  newPeopleRoleId: text().references(() => roles.id),
})

export const identities = sqliteTable(
  'identities',
  {
    providerId: text()
      .notNull()
      .references(() => identityProviders.id, { onDelete: 'cascade' }),
    /** What the provider calls the person. Never changes, unlike names and e-mail addresses. */
    subject: text().notNull(),
    userId: userId(),
    createdAt: text().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.providerId, table.subject] }),
    index('identities_user').on(table.userId),
  ],
)

/** Wrong attempts, so that a restart does not forget them. */
export const attempts = sqliteTable('attempts', {
  /** What is counted. Hashed: people sometimes type their password into the name field. */
  key: text().primaryKey(),
  count: integer().notNull(),
  firstAt: text().notNull(),
  lastAt: text().notNull(),
})

/** Who did what. Nothing here can be changed, and nothing deleted for a year: see `open.ts`. */
export const activity = sqliteTable(
  'activity',
  {
    id: text().primaryKey(),
    at: text().notNull(),
    /** Refers to nobody: the entry stays when the person goes. */
    userId: text(),
    personName: text(),
    /** The model whose proposal it was. */
    proposedBy: text(),
    /** Empty for Let There Be itself. */
    app: text(),
    kind: text().notNull(),
    thing: text().notNull(),
    details: text({ mode: 'json' }).$type<ActivityEntry['details']>().notNull(),
    from: text({ enum: activityPlaces }).notNull(),
    address: text().notNull(),
    /** Empty if it worked. */
    problem: text({ enum: errorCodes }),
  },
  (table) => [index('activity_at').on(table.at), index('activity_user').on(table.userId, table.at)],
)

/** A service this app is connected with. */
export const connections = sqliteTable('connections', {
  /** Readable, because it stands in addresses and rights: `jellyfin`, then `jellyfin-2`. */
  id: text().primaryKey(),
  /** The connector that speaks with it, for example `proxmox`. */
  connector: text().notNull(),
  name: text().notNull(),
  /** Its file in the catalogue, if it has one. */
  entry: text(),
  category: text({ enum: categoryIds }).notNull().default('other'),
  address: text().notNull(),
  /** Of the one certificate an admin has confirmed, if no known authority vouches for it. */
  fingerprint: text(),
  /** Whether everybody uses the same account there, or each their own. */
  accounts: text({ enum: ['shared', 'perPerson'] }).notNull(),
  /** What the connector wants to know, without anything secret. */
  settings: text({ mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  /** The machine it runs on, if we have made that: on which connected host, and its number there. */
  machine: text({ mode: 'json' }).$type<{ host: string; id: string }>(),
  createdAt: text().notNull(),
})

/** Encrypted. Goes with its connection, and with the person it belongs to. */
export const credentials = sqliteTable(
  'credentials',
  {
    id: text().primaryKey(),
    connectionId: text()
      .notNull()
      .references(() => connections.id, { onDelete: 'cascade' }),
    /** Empty: everybody uses it. */
    userId: text().references(() => users.id, { onDelete: 'cascade' }),
    field: text().notNull(),
    sealed: blob({ mode: 'buffer' }).notNull(),
    changedAt: text().notNull(),
  },
  (table) => [
    uniqueIndex('credentials_own').on(table.connectionId, table.field, table.userId),
    // SQLite takes two empty values for different ones, so the shared ones need their own rule.
    uniqueIndex('credentials_shared')
      .on(table.connectionId, table.field)
      .where(sql`${table.userId} is null`),
    index('credentials_user').on(table.userId),
  ],
)

/** Long jobs. A restart does not lose them (docs/PROVISIONING.md section 3). */
export const tasks = sqliteTable(
  'tasks',
  {
    id: text().primaryKey(),
    kind: text().notNull(),
    /** Never a credential: those belong into the vault. */
    input: text({ mode: 'json' }).$type<unknown>().notNull(),
    app: text(),
    thing: text().notNull(),
    /** Who started it. Empty if it began by plan. */
    userId: text().references(() => users.id, { onDelete: 'set null' }),
    /** Two tasks with the same one never run at the same time. */
    lock: text(),
    state: text({ enum: ['running', 'undoing', 'done', 'failed', 'undone'] }).notNull(),
    problem: text({ mode: 'json' }).$type<Task['problem']>(),
    createdAt: text().notNull(),
    endedAt: text(),
  },
  (table) => [index('tasks_state').on(table.state)],
)

export const taskSteps = sqliteTable(
  'task_steps',
  {
    taskId: text()
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    id: text().notNull(),
    state: text({ enum: stepStates }).notNull(),
    /** How often it was begun since somebody last said "try again". */
    begun: integer().notNull(),
    /** What it gave back, for later steps and for undoing it. */
    result: text({ mode: 'json' }).$type<unknown>(),
    startedAt: text(),
    endedAt: text(),
  },
  (table) => [primaryKey({ columns: [table.taskId, table.position] })],
)

export const taskLog = sqliteTable(
  'task_log',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    taskId: text()
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    step: text().notNull(),
    at: text().notNull(),
    text: text().notNull(),
  },
  (table) => [index('task_log_task').on(table.taskId, table.id)],
)

/** When what happens by plan last worked, so that a night without power is made up for. */
export const jobs = sqliteTable('jobs', { id: text().primaryKey(), workedAt: text().notNull() })

export const alerts = sqliteTable(
  'alerts',
  {
    id: text().primaryKey(),
    /** The cause. As long as it lasts there is one alert, however often it is noticed. */
    key: text().notNull(),
    kind: text().notNull(),
    app: text(),
    thing: text().notNull(),
    /** Somebody it concerns although they do not administrate anything. */
    userId: text().references(() => users.id, { onDelete: 'set null' }),
    startedAt: text().notNull(),
    endedAt: text(),
  },
  (table) => [
    uniqueIndex('alerts_open')
      .on(table.key)
      .where(sql`${table.endedAt} is null`),
    index('alerts_ended').on(table.endedAt),
  ],
)

/** How people have arranged things for themselves. What everybody begins with is in `settings`. */
export const preferences = sqliteTable('preferences', {
  userId: userId().primaryKey(),
  /** Only what differs from the default. */
  document: text({ mode: 'json' }).$type<Preferences>().notNull(),
  /** From before the last change. */
  previous: text({ mode: 'json' }).$type<Preferences>(),
  version: integer().notNull(),
})

/** Conversations with a model. Only the person who had them ever sees them. */
export const chats = sqliteTable(
  'chats',
  {
    id: text().primaryKey(),
    userId: userId(),
    /**
     * Where the model runs. Refers to nothing: the chats stay when an app is removed, and are there
     * again when it comes back.
     */
    app: text().notNull(),
    kind: text({ enum: chatKinds }).notNull().default('chat'),
    title: text().notNull(),
    model: text().notNull(),
    settings: text({ mode: 'json' }).$type<ChatSettings>().notNull(),
    createdAt: text().notNull(),
    changedAt: text().notNull(),
    /** Can be taken back until the next night. */
    deletedAt: text(),
  },
  (table) => [index('chats_user').on(table.userId, table.app, table.changedAt)],
)

export const chatMessages = sqliteTable(
  'chat_messages',
  {
    id: text().primaryKey(),
    chatId: text()
      .notNull()
      .references(() => chats.id, { onDelete: 'cascade' }),
    /** Counts up from zero. IDs that are made in the same moment do not say which came first. */
    place: integer().notNull(),
    role: text({ enum: ['user', 'assistant'] }).notNull(),
    text: text().notNull(),
    pictures: text({ mode: 'json' }).$type<string[]>().notNull().default([]),
    thinking: text().notNull().default(''),
    steps: text({ mode: 'json' }).$type<ChatStep[]>().notNull().default([]),
    model: text(),
    at: text().notNull(),
    state: text({ enum: ['writing', 'done', 'stopped', 'failed'] }).notNull(),
    problem: text({ mode: 'json' }).$type<ChatMessage['problem']>(),
    facts: text({ mode: 'json' }).$type<ChatMessage['facts']>(),
  },
  (table) => [uniqueIndex('chat_messages_place').on(table.chatId, table.place)],
)

/** Pictures that people have brought along. The file has the ID as its name. */
export const uploads = sqliteTable('uploads', {
  id: text().primaryKey(),
  /** Null: they are gone, but everyone still begins with their picture. */
  userId: text().references(() => users.id, { onDelete: 'set null' }),
  kind: text({ enum: uploadKinds }).notNull(),
  size: integer().notNull(),
  createdAt: text().notNull(),
})

/** Each person for themselves. By cause: what comes and goes stays quiet. */
export const alertMutes = sqliteTable(
  'alert_mutes',
  { userId: userId(), key: text().notNull(), until: text().notNull() },
  (table) => [primaryKey({ columns: [table.userId, table.key] })],
)
