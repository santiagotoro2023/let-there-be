import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import type { Messages } from './en'

export const languages = ['en', 'de'] as const
export type Language = (typeof languages)[number]

/** Only the chosen language is loaded. The types make sure that no text is missing in either. */
const load: Record<Language, () => Promise<Messages>> = {
  en: async () => (await import('./en')).en,
  de: async () => (await import('./de')).de,
}

/** By the name of the text, for example `home.title`. */
export type OwnWords = Readonly<Record<string, string>>
interface Tree {
  readonly [key: string]: string | Tree
}

/** The texts as we wrote them. */
const loaded: Partial<Record<Language, Messages>> = {}
const textsOf = async (language: Language): Promise<Messages> =>
  (loaded[language] ??= await load[language]())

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
  flatTexts(loaded[language] ?? {})

let shown = ''
/** Shows the app in a language, and in the words that somebody has chosen for it. */
export async function changeTexts(language: Language, words: OwnWords = {}): Promise<void> {
  const next = JSON.stringify([language, words])
  if (next === shown) return
  shown = next
  const texts = await textsOf(language)
  // Meanwhile somebody has chosen something else.
  if (next !== shown) return
  i18next.addResourceBundle(language, 'translation', withWords(texts, words), true, true)
  // Also for the same language: it is what makes the pages draw themselves again.
  await i18next.changeLanguage(language)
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
