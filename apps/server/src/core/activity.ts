import { randomUUIDv7 } from 'node:crypto'
import type {
  ActivityChoices,
  ActivityEntry,
  ActivityFilter,
  ActivityPage,
  ActivityPlace,
  ErrorCode,
  OwnActivity,
} from '@let-there-be/shared'
import {
  and,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm'
import { activity, users } from '../db/schema.ts'
import { withoutSecrets, withoutValues } from '../log.ts'
import type { Core } from './core.ts'
import { publish } from './events.ts'
import { seesApp } from './rights.ts'
import { administrates, type Viewer } from './sessions.ts'

/** What is undefined is left out. */
export type Details = Record<string, ActivityEntry['details'][string] | undefined>

export interface NewEntry {
  userId: string | null
  proposedBy?: string | undefined
  app?: string | undefined
  kind: string
  thing?: string | undefined
  details?: Details | undefined
  from: ActivityPlace
  address?: string
  problem?: ErrorCode | undefined
}

/** Writes down who did what. There is no way to change or take back a line. */
export function record(core: Core, entry: NewEntry): void {
  const {
    userId,
    proposedBy = null,
    app,
    kind,
    thing = '',
    details = {},
    from,
    address = '',
    problem,
  } = entry
  const person = userId ? core.db.select().from(users).where(eq(users.id, userId)).get() : undefined
  core.db
    .insert(activity)
    .values({
      ...{ id: randomUUIDv7(), at: core.now().toISOString(), userId, kind, from, address },
      proposedBy,
      thing: withoutValues(thing),
      personName: person?.displayName ?? null,
      app: app ?? null,
      details: JSON.parse(JSON.stringify(withoutSecrets(details))) as ActivityEntry['details'],
      problem: problem ?? null,
    })
    .run()
  const mayRead = (viewer: Viewer) =>
    userId === viewer.user.id ||
    (administrates(core, viewer) && (app === undefined || seesApp(viewer.rights, app)))
  publish(core, ['/activity'], mayRead)
}

/**
 * Admins see everything from where they may administrate, except for apps that are kept from them.
 * Everybody else sees their own.
 */
function visibleTo(core: Core, { user, rights, ...viewer }: Viewer): SQL | undefined {
  const own = eq(activity.userId, user.id)
  if (!administrates(core, { user, rights, ...viewer })) return own
  const kept = new Set(rights.grants.map(({ app }) => app).filter((app) => !seesApp(rights, app)))
  if (kept.size === 0) return undefined
  return or(own, isNull(activity.app), notInArray(activity.app, [...kept]))
}

const comings: readonly OwnActivity[] = ['sign_in', 'sign_out', 'proof']

export function readActivity(core: Core, viewer: Viewer, filter: ActivityFilter): ActivityPage {
  const { id: one, changes, person, app, kind, from, result, thing, since, before, limit } = filter
  const [at = '', id = ''] = before?.split('_') ?? []
  const rows = core.db
    .select()
    .from(activity)
    .where(
      and(
        visibleTo(core, viewer),
        one === undefined ? undefined : eq(activity.id, one),
        changes && or(notInArray(activity.kind, [...comings]), isNotNull(activity.problem)),
        person === undefined ? undefined : eq(activity.userId, person),
        app === undefined ? undefined : eq(activity.app, app),
        kind === undefined ? undefined : eq(activity.kind, kind),
        from === undefined ? undefined : eq(activity.from, from),
        result && (result === 'done' ? isNull(activity.problem) : isNotNull(activity.problem)),
        thing ? sql`instr(lower(${activity.thing}), lower(${thing})) > 0` : undefined,
        since === undefined ? undefined : gte(activity.at, since),
        before === undefined
          ? undefined
          : or(lt(activity.at, at), and(eq(activity.at, at), lt(activity.id, id))),
      ),
    )
    .orderBy(desc(activity.at), desc(activity.id))
    .limit(limit + 1)
    .all()
  const entries = rows.slice(0, limit).map(({ userId, personName, ...row }) => ({
    ...row,
    person: userId === null ? null : { id: userId, name: personName ?? '' },
  }))
  const last = rows.length > limit ? entries.at(-1) : undefined
  return { entries, next: last ? `${last.at}_${last.id}` : null }
}

export function readChoices(core: Core, viewer: Viewer): ActivityChoices {
  const { db } = core
  const visible = visibleTo(core, viewer)
  const people = new Map(
    db
      .select({ id: activity.userId, name: activity.personName })
      .from(activity)
      .where(and(visible, isNotNull(activity.userId)))
      // Whoever has changed their name appears once, with the latest.
      .orderBy(activity.at)
      .all()
      .map(({ id, name }) => [id ?? '', name ?? '']),
  )
  const kinds = db.selectDistinct({ kind: activity.kind }).from(activity).where(visible).all()
  const apps = db.selectDistinct({ app: activity.app }).from(activity).where(visible).all()
  return {
    people: [...people].map(([id, name]) => ({ id, name })),
    apps: apps.flatMap(({ app }) => app ?? []),
    kinds: kinds.map(({ kind }) => kind),
  }
}
