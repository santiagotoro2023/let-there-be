import { z } from 'zod'
import { uploadName } from './uploads.ts'

/** Only addresses a browser may open. `javascript:` would run in this page. */
const webAddress = z.url({ protocol: /^https?$/ }).max(2000)

const widgetSetting = z.union([
  z.string().max(5000),
  z.boolean(),
  z.number(),
  z.array(z.string().max(200)).max(100),
  z.array(z.strictObject({ name: z.string().max(100), url: webAddress })).max(100),
])

/** What somebody has placed on Home. The browser knows which widgets there are. */
export const placedWidget = z.strictObject({
  /** `note`, or `note:k3f9` where there can be several of a kind. */
  id: z.string().min(1).max(100),
  size: z.strictObject({ w: z.int().min(1).max(4), h: z.int().min(1).max(3) }),
  /** What the widget itself has to remember. Apps are named as `app:<id>`. */
  settings: z.record(z.string().max(40), widgetSetting).optional(),
})
const word = z.string().regex(/^[a-z][a-z\d-]{0,39}$/)
const name = z.string().trim().min(1).max(60)
/** Of an app or of a group. */
const id = z.string().min(1).max(100)

/** Everything that belongs to a look, and can be saved under a name. */
const look = z.strictObject({
  /** One of the eight, or a colour of one's own. */
  accent: z.union([word, z.string().regex(/^#[\da-f]{6}$/i)]),
  /** One that comes with the app, `none`, `daily`, or a picture of one's own. */
  background: z.union([word, uploadName]),
  strength: z.enum(['full', 'soft', 'faint']),
  size: z.enum(['90', '100', '110', '125']),
  textSize: z.enum(['small', 'normal', 'large']),
  heading: z.enum(['oswald', 'antonio', 'archivo', 'mona']),
  font: z.enum(['mona', 'inter', 'source', 'atkinson']),
  cards: z.enum(['faint', 'normal', 'strong']),
  corners: z.enum(['sharp', 'normal', 'round']),
  density: z.enum(['default', 'compact', 'extra-compact']),
  grain: z.boolean(),
  motion: z.boolean(),
  wide: z.boolean(),
})

/**
 * Everything people can arrange for themselves (docs/CUSTOMISING.md). Only what differs from the
 * default is there. A name that is not known (any more) stays: with its app it may come back.
 */
export const preferences = z
  .strictObject({
    ...look.shape,
    /** Looks that somebody has saved. */
    looks: z.array(z.strictObject({ id, name, look: look.partial() })).max(20),
    clock: z.enum(['24', '12']),
    /** What opens first: a page, or an app as `app:<id>`. */
    start: z.union([z.enum(['home', 'alerts', 'activity']), z.string().regex(/^app:.{1,100}$/)]),
    /** Other keys for an action, or for a place in the sidebar as `go:<its id>`. Empty: none. */
    keys: z.record(
      z.string().min(1).max(120),
      z.union([z.literal(''), z.string().regex(/^(?:(?:ctrl|alt|g) )?\S{1,20}$/)]),
    ),
    /** Whether shortcuts without Ctrl or Alt work. */
    singleKeys: z.boolean(),
    /** When somebody wants to hear about alerts of a kind (`kind:<kind>`) or an app (`app:<id>`). */
    alertsFor: z.record(z.string().min(1).max(110), z.enum(['now', '5', '15', '60', 'never'])),
    /** How each list is arranged, by its name. The browser knows which columns there are. */
    lists: z.record(
      word,
      z.strictObject({
        order: z.array(word).max(100).optional(),
        hidden: z.array(word).max(100).optional(),
        /** Columns that only show when somebody wants them. */
        shown: z.array(word).max(100).optional(),
        widths: z.record(word, z.int().min(60).max(800)).optional(),
        sort: z.strictObject({ id: word, desc: z.boolean() }).optional(),
        filters: z
          .array(
            z.strictObject({ id, name, values: z.record(z.string().max(40), z.string().max(200)) }),
          )
          .max(50)
          .optional(),
      }),
    ),
    /** Hours of the day, in the time of their computer. */
    quietHours: z.strictObject({
      on: z.boolean(),
      from: z.int().min(0).max(23),
      to: z.int().min(0).max(23),
    }),
    railNames: z.boolean(),
    /** Groups, and pinned apps as `app:<id>`. */
    railOrder: z.array(z.string().max(110)).max(400),
    /** Groups that do not show. */
    railHidden: z.array(id).max(200),
    /** Apps with a place of their own, and pages as `page:<id>`. */
    railPins: z.array(id).max(200),
    /** Groups that show their apps below them in the sidebar with names. */
    railOpen: z.array(id).max(200),
    /** Texts of the app in somebody's own words, per language and by their name in it. */
    words: z.record(
      z.string().regex(/^[a-z]{2}$/),
      z
        .record(
          z
            .string()
            .regex(/^[\w-]+(?:\.[\w-]+)*$/)
            .max(120),
          z.string().min(1).max(500),
        )
        .refine((words) => Object.keys(words).length <= 500),
    ),
    /** Suggestions that somebody does not want to see again. */
    closedHints: z.array(word).max(50),
    /** What the search offers first: pages, actions, and apps as `app:<id>`. */
    favourites: z.array(z.string().min(1).max(120)).max(50),
    /** Other names and icons for groups, and groups of one's own. */
    railGroups: z
      .array(z.strictObject({ id, name: name.optional(), icon: word.optional() }))
      .max(100),
    /** What somebody calls an app, and the group they look for it in. */
    ownApps: z.record(
      id,
      z.strictObject({
        name: name.optional(),
        group: id.optional(),
        icon: z.union([word, uploadName]).optional(),
      }),
    ),
    /** The first page of Home. */
    widgets: z.array(placedWidget).max(100),
    /** More pages of Home, each with a tab. */
    homes: z.array(z.strictObject({ id, name, widgets: z.array(placedWidget).max(100) })).max(20),
  })
  .partial()
export type Preferences = z.infer<typeof preferences>

/** The pictures of people that these settings show. */
export const uploadsIn = ({ background, ownApps, looks }: Preferences): string[] =>
  [
    background,
    ...Object.values(ownApps ?? {}).map(({ icon }) => icon),
    ...(looks ?? []).map(({ look: { background: its } }) => its),
  ].flatMap((one) => (one?.startsWith('upload:') ? one.slice('upload:'.length) : []))

export const preferenceKey = preferences.keyof()
export type PreferenceKey = z.infer<typeof preferenceKey>

const everyKey = Object.fromEntries(
  Object.entries(preferences.shape).map(([key, schema]) => [key, schema.nullable()]),
) as { [Key in PreferenceKey]: z.ZodNullable<(typeof preferences.shape)[Key]> }

/** What is not named stays. Null: back to the default. */
export const preferencesChange = z.strictObject(everyKey).partial()
export type PreferencesChange = z.infer<typeof preferencesChange>

export const preferencesView = z.strictObject({
  own: preferences,
  everyone: preferences,
  /** What this person cannot change, because an admin has fixed it. */
  locked: z.array(preferenceKey),
  /** Whether there is a last change to take back. */
  undoable: z.boolean(),
})
export type PreferencesView = z.infer<typeof preferencesView>

/** What everybody begins with, and what stays that way. */
export const everyonesDefaults = z.strictObject({
  preferences,
  locked: z.array(preferenceKey),
})
export type EveryonesDefaults = z.infer<typeof everyonesDefaults>

export const defaultsChange = z.strictObject({
  preferences: preferencesChange.optional(),
  locked: z.array(preferenceKey).max(100).optional(),
})
export type DefaultsChange = z.infer<typeof defaultsChange>
