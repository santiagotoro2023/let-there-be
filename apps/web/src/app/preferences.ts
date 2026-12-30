import type {
  Me,
  OwnPreferencesChange,
  PreferenceKey,
  Preferences as Stored,
} from '@let-there-be/shared'
import { accents, cardStrength, customAccent, type Accent, type AccentName } from '../art/accent'
import { isOwnPicture, pictureIds, type Background } from '../art/pictures'
import { languages, type Language, type OwnWords } from '../i18n'
import type { OwnApp, OwnGroup } from './sidebar/arrange'
import { createStore } from './store'

export const densities = ['default', 'compact', 'extra-compact'] as const
export type Density = (typeof densities)[number]

export const strengths = ['full', 'soft', 'faint'] as const
export const sizes = ['90', '100', '110', '125'] as const
export const headings = ['oswald', 'antonio', 'archivo', 'mona'] as const
export const fonts = ['mona', 'inter', 'source', 'atkinson'] as const
export const cardStyles = ['faint', 'normal', 'strong'] as const
export const textSizes = ['small', 'normal', 'large'] as const
export const cornerStyles = ['sharp', 'normal', 'round'] as const
export const clocks = ['24', '12'] as const

/** At once, after so many minutes, or never. */
export const patiences = ['now', '5', '15', '60', 'never'] as const
export type Patience = (typeof patiences)[number]

export interface Preferences {
  language: Language
  /** One of the eight, or a colour of one's own as #rrggbb. */
  accent: AccentName | `#${string}`
  background: Background
  /** Only downwards from the full strength, so that text on it stays readable. */
  strength: (typeof strengths)[number]
  /** Of the whole interface, in percent. */
  size: (typeof sizes)[number]
  textSize: (typeof textSizes)[number]
  heading: (typeof headings)[number]
  font: (typeof fonts)[number]
  /** How clearly cards and lines stand out. */
  cards: (typeof cardStyles)[number]
  corners: (typeof cornerStyles)[number]
  grain: boolean
  motion: boolean
  /** Uses the whole width of a large screen. */
  wide: boolean
  clock: (typeof clocks)[number]
  /** What opens first: a page, or an app as `app:<id>`. */
  start: string
  /** Other keys than ours, by action (`app/keys.ts`). Empty: none. */
  keys: Readonly<Record<string, string>>
  /** Whether shortcuts without Ctrl or Alt work. */
  singleKeys: boolean
  /** When this person wants to hear about an alert, by `kind:<kind>` and `app:<id>`. */
  alertsFor: Readonly<Record<string, Patience>>
  quietHours: QuietHours
  /** Columns, sorting and saved filters of each list, by its name. */
  lists: Readonly<Record<string, ListSettings>>
  density: Density
  railNames: boolean
  /** The groups of the sidebar in this person's order. New ones come after them. */
  railOrder: readonly string[]
  railHidden: readonly string[]
  /** Apps with a place of their own, and pages as `page:<id>`. */
  railPins: readonly string[]
  /** Groups that show their apps below them in the sidebar with names. */
  railOpen: readonly string[]
  /** Texts of the app in this person's own words, per language. */
  words: Readonly<Record<string, OwnWords>>
  /** Suggestions that this person does not want to see again. */
  closedHints: readonly string[]
  /** What the search offers first. */
  favourites: readonly string[]
  /** Other names and icons for groups, and groups of one's own. */
  railGroups: readonly OwnGroup[]
  /** What this person calls an app, and where they look for it. */
  ownApps: Readonly<Record<string, OwnApp>>
  /** What is on Home. Null: what everybody begins with. */
  widgets: readonly PlacedWidget[] | null
  /** More pages of Home, each with a tab. */
  homes: readonly HomeTab[]
  /** Looks that somebody has saved under a name. */
  looks: readonly SavedLook[]
  /** These two belong to the device: they depend on its screen. */
  panelWidth: number
  panelHidden: boolean
}
export type ListSettings = NonNullable<Stored['lists']>[string]
export type QuietHours = NonNullable<Stored['quietHours']>
export type PlacedWidget = NonNullable<Stored['widgets']>[number]
export type SavedLook = NonNullable<Stored['looks']>[number]
export type HomeTab = NonNullable<Stored['homes']>[number]

export const panelLimits = { min: 260, max: 480 } as const

export const defaults: Preferences = {
  language: 'en',
  accent: 'violet',
  background: 'figure',
  strength: 'full',
  size: '100',
  textSize: 'normal',
  heading: 'oswald',
  font: 'mona',
  cards: 'normal',
  corners: 'normal',
  grain: true,
  motion: true,
  wide: false,
  clock: '24',
  start: 'home',
  keys: {},
  singleKeys: true,
  alertsFor: {},
  quietHours: { on: false, from: 22, to: 7 },
  lists: {},
  density: 'default',
  railNames: false,
  railOrder: [],
  railHidden: [],
  railPins: [],
  railOpen: [],
  favourites: [],
  closedHints: [],
  words: {},
  railGroups: [],
  ownApps: {},
  widgets: null,
  homes: [],
  looks: [],
  panelWidth: 340,
  panelHidden: false,
}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  list.includes(value as T)

const isWords = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((one) => typeof one === 'string')

const isThing = (value: unknown): value is object => typeof value === 'object' && value !== null

const isOnOff = (value: unknown): value is boolean => typeof value === 'boolean'

const checks: { [K in keyof Preferences]: (value: unknown) => value is Preferences[K] } = {
  language: (value) => isOneOf(languages, value),
  accent: (value): value is Preferences['accent'] =>
    typeof value === 'string' && (value in accents || /^#[\da-f]{6}$/i.test(value)),
  background: (value): value is Background =>
    typeof value === 'string' &&
    (value === 'none' || value === 'daily' || isOneOf(pictureIds, value) || isOwnPicture(value)),
  strength: (value) => isOneOf(strengths, value),
  size: (value) => isOneOf(sizes, value),
  textSize: (value) => isOneOf(textSizes, value),
  heading: (value) => isOneOf(headings, value),
  font: (value) => isOneOf(fonts, value),
  cards: (value) => isOneOf(cardStyles, value),
  corners: (value) => isOneOf(cornerStyles, value),
  grain: isOnOff,
  motion: isOnOff,
  wide: isOnOff,
  clock: (value) => isOneOf(clocks, value),
  start: (value) => typeof value === 'string',
  keys: (value): value is Preferences['keys'] =>
    isThing(value) && Object.values(value).every((one) => typeof one === 'string'),
  singleKeys: isOnOff,
  alertsFor: (value): value is Preferences['alertsFor'] =>
    isThing(value) && Object.values(value).every((one) => isOneOf(patiences, one)),
  lists: (value): value is Preferences['lists'] =>
    isThing(value) && Object.values(value).every(isThing),
  quietHours: (value): value is QuietHours =>
    isThing(value) && 'on' in value && 'from' in value && 'to' in value,
  density: (value) => isOneOf(densities, value),
  railNames: isOnOff,
  railOrder: isWords,
  railHidden: isWords,
  railPins: isWords,
  railOpen: isWords,
  favourites: isWords,
  closedHints: isWords,
  words: (value): value is Preferences['words'] =>
    isThing(value) && Object.values(value).every(isThing),
  railGroups: (value): value is Preferences['railGroups'] =>
    Array.isArray(value) && value.every((one) => isThing(one) && 'id' in one),
  ownApps: (value): value is Preferences['ownApps'] =>
    isThing(value) && Object.values(value).every(isThing),
  homes: (value): value is Preferences['homes'] =>
    Array.isArray(value) && value.every((one) => isThing(one) && 'id' in one && 'widgets' in one),
  looks: (value): value is Preferences['looks'] =>
    Array.isArray(value) && value.every((one) => isThing(one) && 'id' in one && 'look' in one),
  widgets: (value): value is Preferences['widgets'] => value === null || Array.isArray(value),
  panelWidth: (value): value is number =>
    typeof value === 'number' && value >= panelLimits.min && value <= panelLimits.max,
  panelHidden: isOnOff,
}

/** What is valid of it. */
function usable(stored: unknown): Partial<Preferences> {
  if (typeof stored !== 'object' || stored === null) return {}
  return Object.fromEntries(
    Object.entries(stored).filter(
      ([key, value]) => key in checks && checks[key as keyof Preferences](value),
    ),
  )
}

/** Takes over what is valid and leaves the default for the rest. */
export const readPreferences = (stored: unknown): Preferences => ({
  ...defaults,
  ...usable(stored),
})

const key = 'let-there-be.preferences'

function load(): Preferences {
  try {
    return readPreferences(JSON.parse(localStorage.getItem(key) ?? 'null'))
  } catch {
    // Unreadable or storage forbidden: the defaults are always good.
    return defaults
  }
}

const isDevice = (name: string): boolean => name === 'panelWidth' || name === 'panelHidden'
const isSame = (one: unknown, other: unknown): boolean =>
  JSON.stringify(one) === JSON.stringify(other)

/** Null: back to what everybody begins with. */
type Change = { [Key in keyof Preferences]?: Preferences[Key] | null }
type Person = Pick<Me, 'id' | 'preferences' | 'language' | 'viewingAs'>

const store = createStore(load())
export const getPreferences = store.get
export const usePreferences = store.use

/** Who is signed in. Without somebody everything stays in this browser. */
const people = createStore<Person | undefined>(undefined)
/** Chosen here, but not yet confirmed by the server. */
let waiting: Change = {}
let sending = false
let save: (change: OwnPreferencesChange) => Promise<unknown> = () => Promise.resolve()
let onFailure: (error: unknown) => void = () => undefined

/** What everybody begins with, on top of what the app brings along. */
const baseOf = ({ preferences: { everyone } }: Person): Preferences => ({
  ...defaults,
  ...usable(everyone),
})

function arrange(): void {
  const now = store.get()
  const { panelWidth, panelHidden } = { ...now, ...usable(waiting) }
  const person = people.get()
  if (!person) return
  const base = baseOf(person)
  const { own, locked } = person.preferences
  const chosen = usable(own)
  for (const [name, value] of Object.entries(waiting)) {
    if (value === null) Reflect.deleteProperty(chosen, name)
    else Object.assign(chosen, { [name]: value })
  }
  for (const name of locked) Reflect.deleteProperty(chosen, name)
  const { language = person.language } = waiting
  show({ ...base, ...chosen, language: language ?? person.language, panelWidth, panelHidden })
}

/** Keeps a copy in the browser, for the first picture of the next visit. */
function show(next: Preferences): void {
  if (isSame(next, store.get())) return
  store.set(next)
  // Somebody else's eyes are only borrowed.
  if (people.get()?.viewingAs) return
  try {
    localStorage.setItem(key, JSON.stringify(next))
  } catch {
    // Storage forbidden: the choice then lasts until the page closes.
  }
}

/** As the server has it now, without asking it. */
const withOwn = (now: Person, change: Change, language: Change['language']): Person => {
  const kept = Object.entries({ ...now.preferences.own, ...change })
  const own = Object.fromEntries(kept.filter(([, value]) => value !== null)) as Stored
  const changed = Object.keys(change).length > 0
  const undoable = now.preferences.undoable || changed
  return {
    ...now,
    ...(language && { language }),
    preferences: { ...now.preferences, own, undoable },
  }
}

/** One after the other, and what is chosen meanwhile goes along with the next. */
async function send(): Promise<void> {
  if (sending) return
  sending = true
  try {
    while (people.get() && Object.keys(waiting).length > 0) {
      const batch = waiting
      const whose = people.get()?.id
      const { language, ...rest } = batch
      let failure: { error: unknown } | undefined
      try {
        await save({ ...rest, ...(language && { language }) } as OwnPreferencesChange)
        // Perhaps somebody else has signed in meanwhile. It is not theirs.
        people.set((now) => (now?.id === whose ? now && withOwn(now, rest, language) : now))
      } catch (error) {
        failure = { error }
      }
      // What was chosen once more in the meantime still has to go.
      waiting = Object.fromEntries(
        Object.entries(waiting).filter(([name, value]) => batch[name as keyof Change] !== value),
      )
      arrange()
      if (failure && people.get()?.id === whose) onFailure(failure.error)
    }
  } finally {
    sending = false
  }
}

export function setPreferences(change: Change): void {
  const person = people.get()
  if (!person) {
    const kept = Object.entries(change).map(([name, value]) => [
      name,
      value ?? defaults[name as keyof Preferences],
    ])
    show({ ...store.get(), ...(Object.fromEntries(kept) as Partial<Preferences>) })
    return
  }
  const base = baseOf(person)
  const entries = Object.entries(change)
  const device = entries.filter(([name]) => isDevice(name))
  if (device.length > 0) show({ ...store.get(), ...Object.fromEntries(device) })
  const personal = entries
    .filter(([name]) => !isDevice(name))
    // A ready-made look sets several at once. What an admin has fixed stays as it is.
    .filter(([name]) => !person.preferences.locked.some((one) => one === name))
    // Only what differs is kept, so that a new default reaches everybody who never chose.
    .map(([name, value]) => {
      // Saved looks stand beside those of everyone and do not replace them, so equal is not less.
      if (name === 'language' || name === 'looks') return [name, value]
      return [name, isSame(value, base[name as keyof Preferences]) ? null : value]
    })
  if (personal.length === 0) return
  waiting = { ...waiting, ...(Object.fromEntries(personal) as Change) }
  arrange()
  void send()
}

/** What the server says about the person who is signed in now. */
export function takePerson(next: Person | undefined): void {
  // What one person chose is never saved for the next one at the same computer.
  if (next?.id !== people.get()?.id) waiting = {}
  people.set(next)
  arrange()
}

export function connectPreferences(server: { save: typeof save; failed: typeof onFailure }): void {
  save = server.save
  onFailure = server.failed
}

/** Whether they chose something else than everybody begins with, and whether they may. */
export function usePreferenceState(): {
  isChanged: (name: PreferenceKey) => boolean
  isLocked: (name: PreferenceKey) => boolean
  base: Preferences
  /** Those this person has saved, also if everyone is offered the same. */
  ownLooks: readonly SavedLook[]
} {
  const now = usePreferences()
  const person = people.use()
  const base = person ? baseOf(person) : defaults
  return {
    isChanged: (name) => !isSame(now[name], base[name]),
    isLocked: (name) => person?.preferences.locked.includes(name) ?? false,
    base,
    ownLooks:
      waiting.looks ?? (waiting.looks === null ? [] : (person?.preferences.own.looks ?? [])),
  }
}

export const accentOf = (accent: Preferences['accent']): Accent =>
  accent in accents ? accents[accent as AccentName] : customAccent(accent)

/** Puts the look on the page. Everything else follows from the tokens. */
export function applyLook(look: Preferences): void {
  const { accent, grain, motion, wide } = look
  const { density, strength, size, textSize, heading, font, cards, corners } = look
  const root = document.documentElement
  Object.assign(root.dataset, {
    density,
    strength,
    size,
    textSize,
    heading,
    font,
    cards,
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
