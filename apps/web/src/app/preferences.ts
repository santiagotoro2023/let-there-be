import { useSyncExternalStore } from 'react'
import { accents, cardStrength, customAccent, type Accent, type AccentName } from '../art/accent'
import { pictureIds, type PictureId } from '../art/pictures'
import { languages, type Language } from '../i18n'

export const densities = ['default', 'compact', 'extra-compact'] as const
export type Density = (typeof densities)[number]

export const strengths = ['full', 'soft', 'faint'] as const
export const textSizes = ['small', 'normal', 'large'] as const
export const cornerStyles = ['sharp', 'normal', 'round'] as const
export const clocks = ['24', '12'] as const

export interface Preferences {
  language: Language
  /** One of the eight, or a colour of one's own as #rrggbb. */
  accent: AccentName | `#${string}`
  background: PictureId | 'none'
  /** Only downwards from the full strength, so that text on it stays readable. */
  strength: (typeof strengths)[number]
  textSize: (typeof textSizes)[number]
  corners: (typeof cornerStyles)[number]
  grain: boolean
  motion: boolean
  /** Uses the whole width of a large screen. */
  wide: boolean
  clock: (typeof clocks)[number]
  density: Density
  railNames: boolean
  /** The groups of the sidebar in this person's order. New ones come after them. */
  railOrder: readonly string[]
  panelWidth: number
  panelHidden: boolean
}

export const panelLimits = { min: 260, max: 480 } as const

export const defaults: Preferences = {
  language: 'en',
  accent: 'violet',
  background: 'figure',
  strength: 'full',
  textSize: 'normal',
  corners: 'normal',
  grain: true,
  motion: true,
  wide: false,
  clock: '24',
  density: 'default',
  railNames: false,
  railOrder: [],
  panelWidth: 340,
  panelHidden: false,
}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  list.includes(value as T)

const isOnOff = (value: unknown): value is boolean => typeof value === 'boolean'

const checks: { [K in keyof Preferences]: (value: unknown) => value is Preferences[K] } = {
  language: (value) => isOneOf(languages, value),
  accent: (value): value is Preferences['accent'] =>
    typeof value === 'string' && (value in accents || /^#[\da-f]{6}$/i.test(value)),
  background: (value) => value === 'none' || isOneOf(pictureIds, value),
  strength: (value) => isOneOf(strengths, value),
  textSize: (value) => isOneOf(textSizes, value),
  corners: (value) => isOneOf(cornerStyles, value),
  grain: isOnOff,
  motion: isOnOff,
  wide: isOnOff,
  clock: (value) => isOneOf(clocks, value),
  density: (value) => isOneOf(densities, value),
  railNames: isOnOff,
  railOrder: (value): value is readonly string[] =>
    Array.isArray(value) && value.every((id) => typeof id === 'string'),
  panelWidth: (value): value is number =>
    typeof value === 'number' && value >= panelLimits.min && value <= panelLimits.max,
  panelHidden: isOnOff,
}

/** Takes over what is valid and leaves the default for the rest. */
export function readPreferences(stored: unknown): Preferences {
  if (typeof stored !== 'object' || stored === null) return defaults
  const valid = Object.entries(stored).filter(
    ([key, value]) => key in checks && checks[key as keyof Preferences](value),
  )
  return { ...defaults, ...(Object.fromEntries(valid) as Partial<Preferences>) }
}

const key = 'let-there-be.preferences'

function load(): Preferences {
  try {
    return readPreferences(JSON.parse(localStorage.getItem(key) ?? 'null'))
  } catch {
    // Unreadable or storage forbidden: the defaults are always good.
    return defaults
  }
}

let current = load()
const listeners = new Set<() => void>()

export const getPreferences = (): Preferences => current

export function setPreferences(change: Partial<Preferences>): void {
  current = { ...current, ...change }
  try {
    localStorage.setItem(key, JSON.stringify(current))
  } catch {
    // Storage forbidden: the choice then lasts until the page closes.
  }
  listeners.forEach((listener) => {
    listener()
  })
}

export function onPreferences(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const usePreferences = (): Preferences => useSyncExternalStore(onPreferences, getPreferences)

export const accentOf = (accent: Preferences['accent']): Accent =>
  accent in accents ? accents[accent as AccentName] : customAccent(accent)

/** Puts the look on the page. Everything else follows from the tokens. */
export function applyLook(look: Preferences): void {
  const { accent, density, strength, textSize, corners, grain, motion, wide } = look
  const root = document.documentElement
  Object.assign(root.dataset, {
    density,
    strength,
    textSize,
    corners,
    grain: grain ? 'on' : 'off',
    motion: motion ? 'on' : 'off',
    width: wide ? 'wide' : 'normal',
  })
  const { fill, onFill, ink } = accentOf(accent)
  root.style.setProperty('--accent', fill)
  root.style.setProperty('--on-accent', onFill)
  root.style.setProperty('--accent-ink', ink)
  root.style.setProperty('--accent-card', `${String(cardStrength(fill))}%`)
}
