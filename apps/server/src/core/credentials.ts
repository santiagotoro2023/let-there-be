import { randomUUIDv7 } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { credentials } from '../db/schema.ts'
import type { Core } from './core.ts'
import { places } from './vault.ts'

/** Whose they are: a person's own, or `null` for the one account everybody uses. */
export interface Holder {
  connectionId: string
  userId: string | null
}

const heldBy = ({ connectionId, userId }: Holder) =>
  and(
    eq(credentials.connectionId, connectionId),
    userId === null ? isNull(credentials.userId) : eq(credentials.userId, userId),
  )

/** Stores new values and leaves fields that are not named as they are. */
export function saveCredentials(
  core: Core,
  holder: Holder,
  values: Readonly<Record<string, string>>,
): void {
  const changedAt = core.now().toISOString()
  core.db.transaction((tx) => {
    for (const [field, value] of Object.entries(values)) {
      const sealed = core.vault.seal(value, ...places.credential({ ...holder, field }))
      const own = and(heldBy(holder), eq(credentials.field, field))
      const { changes } = tx.update(credentials).set({ sealed, changedAt }).where(own).run()
      if (changes > 0) continue
      tx.insert(credentials)
        .values({ id: randomUUIDv7(), ...holder, field, sealed, changedAt })
        .run()
    }
  })
}

/**
 * The values themselves, for the one call that needs them. They never go into an answer of ours:
 * what a page may know is in `describeCredentials`.
 */
export const openCredentials = (core: Core, holder: Holder): Record<string, string> =>
  Object.fromEntries(
    core.db
      .select()
      .from(credentials)
      .where(heldBy(holder))
      .all()
      .map((row) => [row.field, core.vault.open(row.sealed, ...places.credential(row))]),
  )

/** Which fields are filled, and since when. */
export const describeCredentials = ({ db }: Core, holder: Holder) =>
  db
    .select({ field: credentials.field, changedAt: credentials.changedAt })
    .from(credentials)
    .where(heldBy(holder))
    .orderBy(credentials.field)
    .all()

export function removeCredentials({ db }: Core, holder: Holder): void {
  db.delete(credentials).where(heldBy(holder)).run()
}
