import { readPreferences, type Preferences, type SavedLook } from '../../app/preferences'

export const lookKeys = [
  'accent',
  'background',
  'strength',
  'density',
  'size',
  'textSize',
  'heading',
  'font',
  'cards',
  'corners',
  'grain',
  'motion',
  'wide',
] as const

type Look = Pick<Preferences, 'accent' | 'background' | 'density'>

/** Complete looks for people who do not want to choose. */
export const looks = {
  statue: { accent: 'violet', background: 'figure', density: 'default' },
  cathedral: { accent: 'orange', background: 'nave', density: 'default' },
  plain: { accent: 'green', background: 'none', density: 'compact' },
} as const satisfies Record<string, Look>

export type LookName = keyof typeof looks
export const lookNames = Object.keys(looks) as LookName[]

/** Which of the looks is on, if any. */
export const lookOf = (now: Look): LookName | undefined =>
  lookNames.find((name) => {
    const { accent, background, density } = looks[name]
    return now.accent === accent && now.background === background && now.density === density
  })

export type WholeLook = Pick<Preferences, (typeof lookKeys)[number]>

/** All of it, with the default for what the look does not name. */
export const wholeLook = (look: SavedLook['look'] | Preferences): WholeLook => {
  const all = readPreferences(look)
  return Object.fromEntries(lookKeys.map((key) => [key, all[key]])) as WholeLook
}

export const isSameLook = (one: SavedLook['look'] | Preferences, now: Preferences): boolean =>
  JSON.stringify(wholeLook(one)) === JSON.stringify(wholeLook(now))
