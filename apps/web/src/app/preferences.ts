import { useSyncExternalStore } from 'react'
import { accents, cardStrength, customAccent, type Accent, type AccentName } from '../art/accent'
import { pictureIds, type PictureId } from '../art/pictures'
import { languages, type Language } from '../i18n'

export const densities = ['default', 'compact', 'extra-compact'] as const
export type Density = (typeof densities)[number]

export interface Preferences {
  language: Language
  /** One of the eight, or a colour of one's own as #rrggbb. */
  accent: AccentName | `#${string}`
  background: PictureId | 'none'
  density: Density
  railNames: boolean
  panelWidth: number
  panelHidden: boolean
}

export const panelLimits = { min: 260, max: 480 } as const

export const defaults: Preferences = {
  language: 'en',
  accent: 'violet',
  background: 'figure',
  density: 'default',
  railNames: false,
  panelWidth: 340,
  panelHidden: false,
}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  list.includes(value as T)

const checks: { [K in keyof Preferences]: (value: unknown) => value is Preferences[K] } = {
  language: (value) => isOneOf(languages, value),
  accent: (value): value is Preferences['accent'] =>
    typeof value === 'string' && (value in accents || /^#[\da-f]{6}$/i.test(value)),
  background: (value) => value === 'none' || isOneOf(pictureIds, value),
  density: (value) => isOneOf(densities, value),
  railNames: (value) => typeof value === 'boolean',
  panelWidth: (value): value is number =>
    typeof value === 'number' && value >= panelLimits.min && value <= panelLimits.max,
  panelHidden: (value) => typeof value === 'boolean',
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
export function applyLook({ accent, density }: Pick<Preferences, 'accent' | 'density'>): void {
  const root = document.documentElement
  const { fill, onFill, ink } = accentOf(accent)
  root.style.setProperty('--accent', fill)
  root.style.setProperty('--on-accent', onFill)
  root.style.setProperty('--accent-ink', ink)
  root.style.setProperty('--accent-card', `${String(cardStrength(fill))}%`)
  root.dataset.density = density
}
