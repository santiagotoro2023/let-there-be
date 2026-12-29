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
import type { Viewer } from './sessions.ts'
import { getSetting, networkSettings } from './settings.ts'

/** One day more than the database itself insists on (`db/open.ts`), so that the clocks agree. */
const keptDays = 366
const day = 24 * 60 * 60_000

/** What is undefined is left out. */
export type Details = Record<string, ActivityEntry['details'][string] | undefined>

export interface NewEntry {
  userId: string | null
  app?: string
  kind: string
  thing?: string | undefined
  details?: Details | undefined
  from: ActivityPlace
  address?: string
  problem?: ErrorCode | undefined
}

const cleaned = new WeakMap<Core, number>()

/** Once a day everything older than a year goes (D43). */
function forgetOld(core: Core): void {
  const now = core.now().getTime()
  if (now - (cleaned.get(core) ?? 0) < day) return
  cleaned.set(core, now)
  const limit = new Date(now - keptDays * day).toISOString()
  core.db.delete(activity).where(lt(activity.at, limit)).run()
}

/** Writes down who did what. There is no way to change or take back a line. */
export function record(core: Core, entry: NewEntry): void {
  forgetOld(core)
  const { userId, app, kind, thing = '', details = {}, from, address = '', problem } = entry
  const person = userId ? core.db.select().from(users).where(eq(users.id, userId)).get() : undefined
  core.db
    .insert(activity)
    .values({
      ...{ id: randomUUIDv7(), at: core.now().toISOString(), userId, kind, from, address },
      thing: withoutValues(thing),
      personName: person?.displayName ?? null,
      app: app ?? null,
      details: JSON.parse(JSON.stringify(withoutSecrets(details))) as ActivityEntry['details'],
      problem: problem ?? null,
    })
    .run()
}

/** Admins see everything, from where they may administrate. Everybody else sees their own. */
function visibleTo(core: Core, { role, user, zone }: Viewer): SQL | undefined {
  const admin = role.base === 'owner' || role.base === 'admin'
  if (admin && getSetting(core, networkSettings)[zone].administration) return undefined
  return eq(activity.userId, user.id)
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
