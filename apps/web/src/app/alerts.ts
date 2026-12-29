import type { Alert, AlertsView, ownAlerts } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { agoIn, minutesSince, useLocale } from '../i18n/format'
import { useServer } from '../server/queries'

type Kind = (typeof ownAlerts)[number]

export const useAlertList = () => useServer<AlertsView>('/alerts')

const none: AlertsView = { open: [], resolved: [] }

export function useAlerts() {
  const { open, resolved } = useAlertList().data ?? none
  /** What this person wants to hear about. */
  return { open, resolved, loud: open.filter(({ mutedUntil }) => mutedUntil === null) }
}

/** The words for one alert. */
export function useAlertWords() {
  const { t } = useTranslation()
  const locale = useLocale()
  const nameOf = ({ kind, thing, app }: Alert) =>
    kind === 'job_failed' ? t(`alerts.jobs.${thing as 'apps'}`) : thing || (app ?? '')
  return {
    nameOf,
    titleOf: (alert: Alert) => t(`alerts.kinds.${alert.kind as Kind}`, { name: nameOf(alert) }),
    pastOf: (alert: Alert) => t(`alerts.past.${alert.kind as Kind}`, { name: nameOf(alert) }),
    sinceOf: ({ startedAt }: Alert) =>
      t('alerts.since', { time: agoIn(locale, minutesSince(startedAt)) }),
  }
}
