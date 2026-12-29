import { useTranslation } from 'react-i18next'

/** The formats of docs/COPY.md: Swiss for German, British for English. */
export const localeOf = (language: string): string => (language === 'de' ? 'de-CH' : 'en-GB')

/** The locale for `Intl`, in the language the person has chosen. */
export function useLocale(): string {
  const { i18n } = useTranslation()
  return localeOf(i18n.language)
}
