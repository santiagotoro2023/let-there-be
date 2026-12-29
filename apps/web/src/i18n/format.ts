import { useTranslation } from 'react-i18next'

/** The formats of docs/COPY.md: Swiss for German, British for English. */
export const localeOf = (language: string): string => (language === 'de' ? 'de-CH' : 'en-GB')

/** The locale for `Intl`, in the language the person has chosen. */
export function useLocale(): string {
  const { i18n } = useTranslation()
  return localeOf(i18n.language)
}

const day = 24 * 60

/** "4 minutes ago" up to 24 hours, then the date (docs/COPY.md). */
export function agoIn(locale: string, minutes: number): string {
  if (minutes < day) {
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
    return minutes < 60
      ? relative.format(-Math.max(0, Math.round(minutes)), 'minute')
      : relative.format(-Math.floor(minutes / 60), 'hour')
  }
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
    Date.now() - minutes * 60_000,
  )
}
