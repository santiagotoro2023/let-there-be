import { z } from 'zod'

/** What somebody has placed on Home. The browser knows which widgets there are. */
export const placedWidget = z.strictObject({
  id: z.string().min(1).max(100),
  size: z.strictObject({ w: z.int().min(1).max(4), h: z.int().min(1).max(3) }),
})
const word = z.string().regex(/^[a-z][a-z\d-]{0,39}$/)

/**
 * Everything people can arrange for themselves (docs/CUSTOMISING.md). Only what differs from the
 * default is there. A name that is not known (any more) stays: with its app it may come back.
 */
export const preferences = z
  .strictObject({
    /** One of the eight, or a colour of one's own. */
    accent: z.union([word, z.string().regex(/^#[\da-f]{6}$/i)]),
    background: word,
    strength: z.enum(['full', 'soft', 'faint']),
    textSize: z.enum(['small', 'normal', 'large']),
    corners: z.enum(['sharp', 'normal', 'round']),
    density: z.enum(['default', 'compact', 'extra-compact']),
    clock: z.enum(['24', '12']),
    grain: z.boolean(),
    motion: z.boolean(),
    wide: z.boolean(),
    railNames: z.boolean(),
    railOrder: z.array(z.string().max(100)).max(200),
    widgets: z.array(placedWidget).max(100),
  })
  .partial()
export type Preferences = z.infer<typeof preferences>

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
