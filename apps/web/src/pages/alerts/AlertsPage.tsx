import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { agoIn, durationIn, useLocale } from '../../i18n/format'
import { mute, unmute, useAlerts } from '../../sample/alerts'
import { useViewer } from '../../sample/people'
import {
  Button,
  buttonClass,
  Card,
  EmptyState,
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
  const { open, resolved, nameOf } = useAlerts()
  const [tab, setTab] = useState<'open' | 'resolved'>('open')
  const time = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <Stage title={t('alerts.title')} description={t('alerts.text')}>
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
              {open.map(({ id, app, kind, minutesAgo, mutedUntil }) => {
                const name = nameOf(app)
                const title = t(`home.problem.${kind}`, { name })
                return (
                  <Row
                    key={id}
                    title={title}
                    description={
                      mutedUntil
                        ? t('alerts.mutedUntil', { time: time.format(mutedUntil) })
                        : t(`home.problem.${kind}Since`, { time: agoIn(locale, minutesAgo) })
                    }
                    {...(admin
                      ? {
                          end: (
                            <>
                              <Link
                                to="/a/$app"
                                params={{ app }}
                                className={buttonClass({ size: 'small' })}
                              >
                                {t(`home.problem.${kind}Fix`)}
                              </Link>
                              {mutedUntil ? (
                                <Button
                                  size="small"
                                  onClick={() => {
                                    unmute(id)
                                  }}
                                >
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
                                        onSelect: () => {
                                          mute(id, hours)
                                          toast.done(t('alerts.muted', { name }), {
                                            undo: () => {
                                              unmute(id)
                                            },
                                          })
                                        },
                                      })),
                                    },
                                  ]}
                                />
                              )}
                            </>
                          ),
                        }
                      : { value: t('home.adminsKnow') })}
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
              {resolved.map(({ id, app, minutesAgo, lasted }) => (
                <Row
                  key={id}
                  title={t('alerts.wasSilent', { name: nameOf(app) })}
                  description={t('alerts.lasted', { time: durationIn(locale, lasted) })}
                  value={agoIn(locale, minutesAgo)}
                />
              ))}
            </Card>
          )}
        </TabPanel>
      </Tabs>
    </Stage>
  )
}
