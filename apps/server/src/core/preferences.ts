import {
  everyonesDefaults,
  preferences as schema,
  type DefaultsChange,
  type EveryonesDefaults,
  type OwnPreferencesChange,
  type Preferences,
  type PreferencesChange,
  type PreferencesView,
} from '@let-there-be/shared'
import { eq } from 'drizzle-orm'
import { preferences, users } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import type { Core } from './core.ts'
import { publish } from './events.ts'
import { seesApp, type Rights } from './rights.ts'
import { administrates, type Viewer } from './sessions.ts'
import { defineSetting, getSetting, setSetting } from './settings.ts'

const defaults = defineSetting({
  key: 'defaults',
  schema: everyonesDefaults,
  fallback: { preferences: {}, locked: [] },
})

/** How the documents look today. A later version changes older ones when it reads them. */
const version = 1

/** It comes with every page that is opened. Far more than anybody arranges by hand. */
const mostCharacters = 200_000

const apply = (before: Preferences, change: PreferencesChange): Preferences => {
  const next = schema.parse(
    Object.fromEntries(
      Object.entries({ ...before, ...change }).filter(
        ([, value]) => value !== null && value !== undefined,
      ),
    ),
  )
  if (JSON.stringify(next).length > mostCharacters) throw new Problem('invalid', { detail: 'size' })
  return next
}

const rowOf = ({ db }: Core, userId: string) =>
  db.select().from(preferences).where(eq(preferences.userId, userId)).get()

const documentOf = (core: Core, userId: string): Preferences =>
  schema.parse(rowOf(core, userId)?.document ?? {})

/** An admin who fixes something for others is not held by it. */
const locksFor = (core: Core, viewer: Viewer) =>
  administrates(core, viewer) ? [] : getSetting(core, defaults).locked

const seenIn = <Entry>(rights: Rights, list: readonly Entry[]): Entry[] =>
  list.filter(
    (one) => typeof one !== 'string' || !one.startsWith('app:') || seesApp(rights, one.slice(4)),
  )

type Widget = NonNullable<Preferences['widgets']>[number]
function widgetFor(rights: Rights, widget: Widget): Widget {
  if (!widget.settings) return widget
  const settings = Object.fromEntries(
    Object.entries(widget.settings).map(([key, value]) => [
      key,
      Array.isArray(value) ? (seenIn<unknown>(rights, value) as typeof value) : value,
    ]),
  )
  return { ...widget, settings }
}

/** The defaults name apps. Nobody learns from them about one they may not see. */
function forEyesOf(rights: Rights, everyone: Preferences): Preferences {
  const { railPins, ownApps, railOrder, railGroups, widgets, homes, keys, alertsFor, favourites } =
    everyone
  const seen = Object.entries(ownApps ?? {}).filter(([app]) => seesApp(rights, app))
  const inUse = new Set(seen.map(([, { group }]) => group))
  const { start, ...rest } = everyone
  return {
    ...rest,
    ...(start && seenIn(rights, [start]).length > 0 && { start }),
    ...(alertsFor && {
      alertsFor: Object.fromEntries(
        Object.entries(alertsFor).filter(([id]) => seenIn(rights, [id]).length > 0),
      ),
    }),
    ...(keys && {
      keys: Object.fromEntries(
        Object.entries(keys).filter(([id]) => seenIn(rights, [id.replace(/^go:/, '')]).length > 0),
      ),
    }),
    ...(railPins && {
      railPins: railPins.filter((pin) => pin.startsWith('page:') || seesApp(rights, pin)),
    }),
    ...(favourites && {
      // `app:<id> settings` is something about the app, and only for who sees it.
      favourites: favourites.filter((one) => seenIn(rights, one.split(' ', 1)).length > 0),
    }),
    ...(ownApps && { ownApps: Object.fromEntries(seen) }),
    ...(railOrder && { railOrder: seenIn(rights, railOrder) }),
    ...(widgets && { widgets: widgets.map((widget) => widgetFor(rights, widget)) }),
    ...(homes && {
      homes: homes.map((home) => ({
        ...home,
        widgets: home.widgets.map((widget) => widgetFor(rights, widget)),
      })),
    }),
    // A group for the machines alone would give away that there are any.
    ...(railGroups &&
      rights.base !== 'owner' &&
      rights.base !== 'admin' && {
        railGroups: railGroups.filter(({ id }) => !id.startsWith('own-') || inUse.has(id)),
      }),
  }
}

export function viewPreferences(core: Core, viewer: Viewer): PreferencesView {
  return {
    own: documentOf(core, viewer.user.id),
    everyone: forEyesOf(viewer.rights, getSetting(core, defaults).preferences),
    locked: locksFor(core, viewer),
    undoable: (rowOf(core, viewer.user.id)?.previous ?? null) !== null,
  }
}

/** Their other pages and devices follow. */
const tell = (core: Core, userId: string) => {
  publish(core, ['/session'], ({ user }) => user.id === userId)
}

export function changePreferences(
  core: Core,
  viewer: Viewer,
  { language, ...change }: OwnPreferencesChange,
): void {
  const { id: userId } = viewer.user
  if (locksFor(core, viewer).some((key) => change[key] !== undefined && change[key] !== null)) {
    throw new Problem('forbidden', { detail: 'locked' })
  }
  core.db.transaction((tx) => {
    if (language) tx.update(users).set({ language }).where(eq(users.id, userId)).run()
    if (Object.keys(change).length === 0) return
    const previous = documentOf(core, userId)
    const next = { document: apply(previous, change), previous, version }
    tx.insert(preferences)
      .values({ userId, ...next })
      .onConflictDoUpdate({ target: preferences.userId, set: next })
      .run()
  })
  tell(core, userId)
}

/** Takes back the last change. A second time brings it back again. */
export function undoPreferences(core: Core, { user: { id: userId } }: Viewer): void {
  const row = rowOf(core, userId)
  if (!row?.previous) throw new Problem('conflict')
  core.db
    .update(preferences)
    .set({ document: row.previous, previous: row.document })
    .where(eq(preferences.userId, userId))
    .run()
  tell(core, userId)
}

/** The tour begins by itself once per person. */
export function rememberTour(core: Core, { user: { id } }: Viewer): void {
  core.db.update(users).set({ toured: true }).where(eq(users.id, id)).run()
  tell(core, id)
}

export const readDefaults = (core: Core): EveryonesDefaults => getSetting(core, defaults)

export function changeDefaults(core: Core, change: DefaultsChange): void {
  const now = readDefaults(core)
  setSetting(core, defaults, {
    preferences: apply(now.preferences, change.preferences ?? {}),
    locked: [...new Set(change.locked ?? now.locked)],
  })
}
