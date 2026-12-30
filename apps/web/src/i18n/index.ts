import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import { patiently } from '../ui/patiently'

export const languages = ['en', 'de'] as const
export type Language = (typeof languages)[number]

type Load = () => Promise<Tree>
/**
 * Only the chosen language is loaded, and first only what the first page needs. The types make
 * sure that no text is missing in either language.
 */
const load: Record<Language, { first: Load; later: Load }> = {
  en: {
    first: async () => (await import('./en')).en,
    later: async () => (await import('./enLater')).enLater,
  },
  de: {
    first: async () => (await import('./de')).de,
    later: async () => (await import('./deLater')).deLater,
  },
}

/** By the name of the text, for example `home.title`. */
export type OwnWords = Readonly<Record<string, string>>
interface Tree {
  readonly [key: string]: string | Tree
}

/** The texts as we wrote them. */
const loaded: Record<Language, { first?: Tree; later?: Tree }> = { en: {}, de: {} }
const textsOf = async (language: Language, part: 'first' | 'later'): Promise<Tree> =>
  (loaded[language][part] ??= await patiently(load[language][part]))

/** What the app fills in: `{{name}}`. */
export const fieldsOf = (text: string): string[] => (text.match(/\{\{\w+\}\}/g) ?? []).sort()

/**
 * A text without its fields no longer says what it is about. `$t(` would fetch another text, and
 * two that fetch each other never end. An imported file could hold both.
 */
export const canReplace = (ours: string, mine: string): boolean =>
  !mine.includes('$t(') && String(fieldsOf(mine)) === String(fieldsOf(ours))

/** With somebody's own words in the places that exist. */
export const withWords = (tree: Tree, words: OwnWords, path = ''): Tree =>
  Object.fromEntries(
    Object.entries(tree).map(([key, value]): [string, string | Tree] => {
      const name = path + key
      if (typeof value !== 'string') return [key, withWords(value, words, `${name}.`)]
      const mine = Object.hasOwn(words, name) ? words[name] : undefined
      return [key, mine && canReplace(value, mine) ? mine : value]
    }),
  )

/** All texts of a language as we wrote them, by their names. */
export function flatTexts(tree: Tree, path = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[path + key, value]] : flatTexts(value, `${path}${key}.`),
  )
}
export const ourTexts = (language: Language): [string, string][] =>
  flatTexts({ ...loaded[language].first, ...loaded[language].later })

let wanted: { language: Language; words: OwnWords } = { language: 'en', words: {} }
/** Whether some part has asked for more than the first page needs. */
let everything = false
/** The language that has all of it already. */
let complete: Language | undefined

/** Hands over what is wanted, also if that changes while something loads. */
async function bringTexts(): Promise<Language> {
  for (;;) {
    const [now, all] = [wanted, everything]
    const parts = await Promise.all([
      textsOf(now.language, 'first'),
      ...(all ? [textsOf(now.language, 'later')] : []),
    ])
    if (now !== wanted || all !== everything) continue
    for (const part of parts) {
      const texts = withWords(part, now.words)
      i18next.addResourceBundle(now.language, 'translation', texts, true, true)
    }
    if (all) complete = now.language
    return now.language
  }
}

let shown = ''
/** Shows the app in a language, and in the words that somebody has chosen for it. */
export async function changeTexts(language: Language, words: OwnWords = {}): Promise<void> {
  const next = JSON.stringify([language, words])
  if (next === shown) return
  shown = next
  wanted = { language, words }
  // Also for the same language: it is what makes the pages draw themselves again.
  await i18next.changeLanguage(await bringTexts())
}

/** For everything that is not on the first page. Whoever shows such a part waits for this. */
export async function restOfTexts(): Promise<void> {
  if (complete === wanted.language) return
  everything = true
  await bringTexts()
}

export async function startTexts(language: Language, words: OwnWords = {}): Promise<void> {
  i18next.on('languageChanged', (next) => {
    document.documentElement.lang = next === 'de' ? 'de-CH' : 'en-GB'
  })
  await i18next.use(initReactI18next).init({
    lng: language,
    fallbackLng: false,
    resources: {},
    // React escapes already.
    interpolation: { escapeValue: false },
  })
  await changeTexts(language, words)
}
