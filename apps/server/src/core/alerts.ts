import { randomUUIDv7 } from 'node:crypto'
import type { Alert, AlertsView } from '@let-there-be/shared'
import { and, desc, eq, gt, isNotNull, isNull } from 'drizzle-orm'
import { alertMutes, alerts } from '../db/schema.ts'
import { withoutValues } from '../log.ts'
import { Problem } from '../problem.ts'
import type { Core } from './core.ts'
import { publish } from './events.ts'
import { seesApp } from './rights.ts'
import { administrates, type Viewer } from './sessions.ts'

type Row = typeof alerts.$inferSelect

/** How many of the past are shown. */
const shown = 100

export interface Cause {
  /** The same for the same cause, for example `task:<id>`. */
  key: string
  kind: string
  app?: string | null
  thing?: string
  /** Somebody it concerns although they do not administrate anything. */
  userId?: string | null
}

const concerns =
  (core: Core, { app, userId }: Pick<Row, 'app' | 'userId'>) =>
  (viewer: Viewer): boolean => {
    if (app !== null) return seesApp(viewer.rights, app)
    return userId === viewer.user.id || administrates(core, viewer)
  }

/** Something is wrong. Says nothing new if that is known already. */
export function raise(core: Core, cause: Cause): void {
  const { key, kind, app = null, thing = '', userId = null } = cause
  const row = { key, kind, app, thing: withoutValues(thing), userId }
  // The same thing, but broken in another way now.
  const open = and(eq(alerts.key, key), isNull(alerts.endedAt))
  const before = core.db.select().from(alerts).where(open).get()
  if (before && before.kind !== kind) resolve(core, key)
  const { changes } = core.db
    .insert(alerts)
    .values({ ...row, id: randomUUIDv7(), startedAt: core.now().toISOString() })
    .onConflictDoNothing()
    .run()
  if (changes > 0) publish(core, ['/alerts'], concerns(core, row))
}

/** The cause is gone. */
export function resolve(core: Core, key: string): void {
  const ended = core.db
    .update(alerts)
    .set({ endedAt: core.now().toISOString() })
    .where(and(eq(alerts.key, key), isNull(alerts.endedAt)))
    .returning()
    .all()
  for (const row of ended) publish(core, ['/alerts'], concerns(core, row))
}

/** The keys that begin like this and are not over yet. */
export const openAlerts = (core: Core, start: string): string[] =>
  core.db
    .select({ key: alerts.key })
    .from(alerts)
    .where(isNull(alerts.endedAt))
    .all()
    .map(({ key }) => key)
    .filter((key) => key.startsWith(start))

/** What this person may know about, newest first. */
export function readAlerts(core: Core, viewer: Viewer): AlertsView {
  const { db } = core
  const now = core.now().toISOString()
  const mutes = new Map(
    db
      .select()
      .from(alertMutes)
      .where(and(eq(alertMutes.userId, viewer.user.id), gt(alertMutes.until, now)))
      .all()
      .map(({ key, until }) => [key, until]),
  )
  const describe = (row: Row): Alert => {
    const { id, kind, app, thing, startedAt, endedAt, key } = row
    const mutedUntil = mutes.get(key) ?? null
    return { id, kind, app, thing, startedAt, endedAt, mutedUntil }
  }
  const mine = (row: Row) => concerns(core, row)(viewer)
  const open = db.select().from(alerts).where(isNull(alerts.endedAt))
  const past = db.select().from(alerts).where(isNotNull(alerts.endedAt))
  return {
    open: open.orderBy(desc(alerts.startedAt)).all().filter(mine).map(describe),
    // Filtered before it is cut: somebody with one app would otherwise often see nothing.
    resolved: past.orderBy(desc(alerts.endedAt)).all().filter(mine).slice(0, shown).map(describe),
  }
}

/** The alert, if this person may know that there is one. */
export function alertOf(core: Core, viewer: Viewer, id: string): Row {
  const row = core.db.select().from(alerts).where(eq(alerts.id, id)).get()
  if (!row || !concerns(core, row)(viewer)) throw new Problem('not_found')
  return row
}

/** Without hours it is heard again. */
export function muteAlert(core: Core, viewer: Viewer, id: string, hours?: number): void {
  const { key } = alertOf(core, viewer, id)
  const userId = viewer.user.id
  if (hours === undefined) {
    const own = and(eq(alertMutes.userId, userId), eq(alertMutes.key, key))
    core.db.delete(alertMutes).where(own).run()
  } else {
    const until = new Date(core.now().getTime() + hours * 3_600_000).toISOString()
    core.db
      .insert(alertMutes)
      .values({ userId, key, until })
      .onConflictDoUpdate({ target: [alertMutes.userId, alertMutes.key], set: { until } })
      .run()
  }
  publish(core, ['/alerts'], ({ user }) => user.id === userId)
}
