/** "21.12.2026" or "21/12/2026", from "2026-12-21". */
export function writeDate(locale: string, date: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date))
}

/**
 * Back to "2026-12-21". Takes what people type: day first, any separator, two digits for a year of
 * this century, and the form of machines. Gives nothing back for a day that does not exist.
 */
export function readDate(text: string): string | undefined {
  const parts = text.trim().split(/[\s./-]+/)
  if (parts.length !== 3 || parts.some((part) => !/^\d{1,4}$/.test(part))) return undefined
  const [first = '', month = '', last = ''] = parts
  const [day, year] = first.length === 4 ? [last, first] : [first, last]
  if (day.length > 2 || month.length > 2 || (year.length !== 4 && year.length !== 2)) {
    return undefined
  }
  const date = `${year.padStart(4, '20')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  const found = new Date(date)
  // JavaScript makes the 3rd of March out of the 31st of February.
  return !Number.isNaN(found.getTime()) && found.toISOString().startsWith(date) ? date : undefined
}
