import type { Alert, muteHours } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { agoIn, durationIn, minutesSince, useLocale } from '../../i18n/format'
import { AlertFix } from '../../app/AlertFix'
import { useAlerts, useAlertWords } from '../../app/alerts'
import { useProblems } from '../../app/problems'
import { useViewer } from '../../app/session'
import { call } from '../../server/api'
import { askAgain } from '../../server/queries'
import {
  Button,
  buttonClass,
  Card,
  EmptyState,
  Icon,
  IconButton,
  Menu,
  Row,
  TabPanel,
  Tabs,
  toast,
} from '../../ui'

const spans = [
  ['hour', 1],
  ['day', 24],
  ['week', 24 * 7],
] as const

/** Everything that needs attention, newest first (docs/SCREENS.md section 7). */
export function AlertsPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const { admin } = useViewer()
  const { attempt } = useProblems()
  const { open, resolved, loud } = useAlerts()
  const { titleOf, pastOf, sinceOf, nameOf } = useAlertWords()
  const [tab, setTab] = useState<'open' | 'resolved'>('open')
  const time = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })
  const unmute = (id: string) =>
    attempt(t('alerts.notMuted'), async () => {
      await call('DELETE', `/alerts/${id}/mute`)
      await askAgain('/alerts')
    })
  const mute = async (alert: Alert, hours: (typeof muteHours)[number]) => {
    const { id } = alert
    const worked = await attempt(t('alerts.notMuted'), async () => {
      await call('POST', `/alerts/${id}/mute`, { hours })
      await askAgain('/alerts')
    })
    if (!worked) return
    toast.done(t('alerts.muted', { name: nameOf(alert) }), { undo: () => void unmute(id) })
  }
  return (
    <Stage
      title={t('alerts.title')}
      description={t('alerts.text')}
      actions={
        <Link
          to="/settings/$page"
          params={{ page: 'my-alerts' }}
          className={buttonClass({ icon: true })}
        >
          <Icon name="bell" size={16} />
          {t('settings.pages.my-alerts')}
        </Link>
      }
    >
      <Tabs
        label={t('alerts.title')}
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'open', label: t('alerts.open'), count: open.length },
          { value: 'resolved', label: t('alerts.resolved') },
        ]}
      >
        <TabPanel value="open">
          {open.length === 0 ? (
            <EmptyState title={t('home.nothingWrong')} text={t('alerts.none')} />
          ) : (
            <Card>
              {open.map((alert) => {
                const { id, mutedUntil } = alert
                const title = titleOf(alert)
                return (
                  <Row
                    key={id}
                    title={title}
                    description={
                      mutedUntil
                        ? t('alerts.mutedUntil', { time: time.format(new Date(mutedUntil)) })
                        : loud.includes(alert)
                          ? sinceOf(alert)
                          : `${sinceOf(alert)}. ${t('alerts.quiet')}`
                    }
                    end={
                      <>
                        {admin ? <AlertFix alert={alert} /> : <span>{t('home.adminsKnow')}</span>}
                        {mutedUntil ? (
                          <Button size="small" onClick={() => void unmute(id)}>
                            {t('alerts.unmute')}
                          </Button>
                        ) : (
                          <Menu
                            trigger={
                              <IconButton
                                icon="more-horizontal"
                                label={t('ui.actionsFor', { name: title })}
                              />
                            }
                            groups={[
                              {
                                label: t('alerts.mute'),
                                entries: spans.map(([span, hours]) => ({
                                  label: t(`alerts.spans.${span}`),
                                  onSelect: () => void mute(alert, hours),
                                })),
                              },
                            ]}
                          />
                        )}
                      </>
                    }
                  />
                )
              })}
            </Card>
          )}
        </TabPanel>
        <TabPanel value="resolved">
          {resolved.length === 0 ? (
            <EmptyState title={t('home.nothingYet')} text={t('alerts.noneResolved')} />
          ) : (
            <Card>
              {resolved.map((alert) => {
                const { id, startedAt, endedAt } = alert
                const ended = endedAt ?? startedAt
                const lasted = (Date.parse(ended) - Date.parse(startedAt)) / 60_000
                return (
                  <Row
                    key={id}
                    title={pastOf(alert)}
                    description={t('alerts.lasted', { time: durationIn(locale, lasted) })}
                    value={agoIn(locale, minutesSince(ended))}
                  />
                )
              })}
            </Card>
          )}
        </TabPanel>
      </Tabs>
    </Stage>
  )
}
