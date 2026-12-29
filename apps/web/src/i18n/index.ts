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

export async function changeLanguage(language: Language): Promise<void> {
  if (!i18next.hasResourceBundle(language, 'translation')) {
    i18next.addResourceBundle(language, 'translation', await load[language]())
  }
  await i18next.changeLanguage(language)
}

export async function startTexts(language: Language): Promise<void> {
  i18next.on('languageChanged', (next) => {
    document.documentElement.lang = next === 'de' ? 'de-CH' : 'en-GB'
  })
  await i18next.use(initReactI18next).init({
    lng: language,
    fallbackLng: false,
    resources: { [language]: { translation: await load[language]() } },
    // React escapes already.
    interpolation: { escapeValue: false },
  })
}
