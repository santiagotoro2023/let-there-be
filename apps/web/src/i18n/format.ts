import { createContext, useContext } from 'react'
import { useTranslation } from 'react-i18next'

/** The formats of docs/COPY.md: Swiss for German, British for English. */
export const localeOf = (language: string): string => (language === 'de' ? 'de-CH' : 'en-GB')

/** 24 or 12 hours, as the person has chosen. */
export const ClockContext = createContext<'24' | '12'>('24')

/** The locale for `Intl`, in the language and with the clock the person has chosen. */
export function useLocale(): string {
  const { i18n } = useTranslation()
  const locale = localeOf(i18n.language)
  return useContext(ClockContext) === '12' ? `${locale}-u-hc-h12` : locale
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

export const minutesSince = (time: string): number => (Date.now() - Date.parse(time)) / 60_000

/** "22:00" or "10:00 pm". */
export const hourIn = (locale: string, hour: number): string =>
  new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(
    new Date(2026, 0, 1, hour),
  )

/** "12 days", "5 hours": the largest unit that fits. */
export function durationIn(locale: string, minutes: number): string {
  const [value, unit] =
    minutes >= day
      ? [Math.floor(minutes / day), 'day']
      : minutes >= 60
        ? [Math.floor(minutes / 60), 'hour']
        : [Math.floor(minutes), 'minute']
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(value)
}

/** "3.4 MB": for files and disks, in the units of whoever sells them. */
export function sizeIn(locale: string, bytes: number): string {
  const units = ['kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const
  const step = Math.min(units.length, Math.max(1, Math.floor(Math.log10(Math.max(bytes, 1)) / 3)))
  const value = bytes / 1000 ** step
  return new Intl.NumberFormat(locale, {
    ...{ style: 'unit', unit: units[step - 1], unitDisplay: 'short' },
    maximumFractionDigits: value < 10 ? 1 : 0,
  }).format(value)
}

export const numberIn = (locale: string, value: number): string =>
  new Intl.NumberFormat(locale).format(value)

/** US dollars, because that is what everything abroad is priced in. */
export const moneyIn = (locale: string, value: number): string =>
  new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(value)

/** "30 Dec 2026, 12:04": when two on the same day have to be told apart. */
export const writtenAt = (locale: string, time: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(time),
  )

export const dayIn = (locale: string, time: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(time))
