import type { App, WebCertificate, WebCertificates } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { openTasks } from '../../app/tasks/open'
import { minutesSince } from '../../i18n/format'
import { askAgain } from '../../server/queries'
import { toast, type Tone } from '../../ui'
import { act, finished, useRead } from '../service'

export const useCertificates = (app: App) =>
  useRead<WebCertificates>(app, 'certificates', {}, { every: 30 })

export const mayCertify = (app: App) => app.actions.includes('certificate.get')

export const certificateTitle = ({ names, name, chain }: WebCertificate) =>
  names.join(', ') || name || chain

/** Whole days until it ends. Below zero once it has. */
export const daysLeft = ({ until }: WebCertificate) => Math.floor(-minutesSince(until) / 1440)

/** `*.example.ch` holds for one name in front of it, not for two and not for none. */
export const covers = ({ names }: Pick<WebCertificate, 'names'>, name: string) =>
  names.some(
    (one) => one === name || (one.startsWith('*.') && one.slice(1) === name.replace(/^[^.]*/, '')),
  )

/** The one that holds for every name of a site, and of those the one that lasts longest. */
export const fitting = (all: readonly WebCertificate[], names: readonly string[]) =>
  names.length === 0
    ? undefined
    : all
        .filter((one) => daysLeft(one) >= 0 && names.every((name) => covers(one, name)))
        .sort((a, b) => b.until.localeCompare(a.until))[0]

/** The name that it is kept under: the first one it is for, unless that is taken. */
export function shortName(names: readonly string[], taken: readonly string[]): string {
  const first = (names[0] ?? '').replace(/^\*\./, '').slice(0, 70)
  for (let count = 1; ; count++) {
    const name = count === 1 ? first : `${first}-${String(count)}`
    if (!taken.includes(name)) return name
  }
}

export function useCertificateState() {
  const { t } = useTranslation()
  return (one: WebCertificate): { tone: Tone; word: string } => {
    if (daysLeft(one) < 0) return { tone: 'bad', word: t('certificates.over') }
    if (one.problem) return { tone: 'bad', word: t('certificates.notRenewed') }
    if (one.isLate) return { tone: 'warn', word: t('certificates.late') }
    return { tone: 'ok', word: t('certificates.good') }
  }
}

/** Getting one takes minutes. Whoever leaves the page finds it among the tasks. */
export function useFetching(app: App) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  return (action: string, input: object, begun?: () => void) =>
    attempt(t('certificates.failed'), async () => {
      const task = await act(app, action, input)
      begun?.()
      if (task) {
        openTasks(task)
        try {
          await finished(task)
        } finally {
          await askAgain(`/apps/${app.id}`)
        }
      }
      toast.done(t('certificates.done'))
    })
}
