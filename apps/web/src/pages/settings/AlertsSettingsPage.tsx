import { useTranslation } from 'react-i18next'
import { AppTile, useApps } from '../../app/apps'
import { appId, kindId } from '../../app/hearing'
import {
  patiences,
  setPreferences,
  usePreferences,
  usePreferenceState,
  type Patience,
} from '../../app/preferences'
import { useViewer } from '../../app/session'
import { Stage } from '../../app/shell'
import { hourIn, useLocale } from '../../i18n/format'
import { Button, Card, Row, Section, Select, Switch, toast } from '../../ui'
import { adminAlertKinds, alertKinds } from './settingWords'
import styles from './settings.module.css'

const hours = Array.from({ length: 24 }, (_, hour) => String(hour))

/** What somebody wants to hear about, and when (docs/CUSTOMISING.md section 2). */
export function AlertsSettingsPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const { apps } = useApps()
  const { admin } = useViewer()
  const { alertsFor, quietHours } = usePreferences()
  const { isChanged, isLocked } = usePreferenceState()
  const locked = isLocked('alertsFor')
  const quietLocked = isLocked('quietHours')
  const { on, from, to } = quietHours

  const wish = (id: string, name: string) => (
    <Select
      hideLabel
      label={name}
      value={alertsFor[id] ?? 'now'}
      disabled={locked}
      onChange={(patience: Patience) => {
        const wishes = Object.entries({ ...alertsFor, [id]: patience }).filter(
          ([, one]) => one !== 'now',
        )
        setPreferences({ alertsFor: wishes.length > 0 ? Object.fromEntries(wishes) : null })
      }}
      options={patiences.map((value) => ({ value, label: t(`myAlerts.patience.${value}`) }))}
    />
  )
  const hour = (key: 'from' | 'to', value: number) => (
    <Select
      hideLabel
      label={t(`myAlerts.${key}`)}
      value={String(value)}
      disabled={quietLocked || !on}
      onChange={(next) => {
        setPreferences({ quietHours: { ...quietHours, [key]: Number(next) } })
      }}
      options={hours.map((one) => ({
        value: one,
        label: hourIn(locale, Number(one)),
      }))}
    />
  )
  const reason = (isFixed: boolean) =>
    isFixed ? { description: t('appearance.locked') } : undefined

  return (
    <Stage
      width="settings"
      title={t('settings.pages.my-alerts')}
      description={t('myAlerts.text')}
      actions={
        <Button
          icon="undo"
          disabled={!isChanged('alertsFor') && !isChanged('quietHours')}
          onClick={() => {
            setPreferences({ alertsFor: null, quietHours: null })
            toast.done(t('myAlerts.isDefault'), {
              undo: () => {
                setPreferences({ alertsFor, quietHours })
              },
            })
          }}
        >
          {t('home.standard')}
        </Button>
      }
    >
      <Section title={t('appearance.quietHours')} {...reason(quietLocked)}>
        <Card>
          <Row
            title={t('appearance.quietHours')}
            description={t('myAlerts.quietText')}
            end={
              <Switch
                label={t('appearance.quietHours')}
                checked={on}
                disabled={quietLocked}
                onChange={(next) => {
                  setPreferences({ quietHours: { ...quietHours, on: next } })
                }}
              />
            }
          />
          <Row
            title={t('myAlerts.between')}
            {...(on && from === to && { description: t('myAlerts.same') })}
            end={
              <span className={styles.hours}>
                {hour('from', from)}
                {hour('to', to)}
              </span>
            }
          />
        </Card>
      </Section>
      <Section title={t('myAlerts.kinds')} {...reason(locked)}>
        <Card>
          {[...alertKinds, ...(admin ? adminAlertKinds : [])].map((kind) => {
            const name = t(`myAlerts.kind.${kind}`)
            return <Row key={kind} title={name} end={wish(kindId(kind), name)} />
          })}
        </Card>
      </Section>
      {apps.length > 0 && (
        <Section title={t('apps.title')} description={t('myAlerts.appsText')}>
          <Card>
            {apps.map((app) => (
              <Row
                key={app.id}
                tile={<AppTile app={app} size="small" />}
                title={app.name}
                end={wish(appId(app.id), app.name)}
              />
            ))}
          </Card>
        </Section>
      )}
    </Stage>
  )
}
