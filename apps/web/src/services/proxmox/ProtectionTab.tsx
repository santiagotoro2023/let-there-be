import type { App, AppSettings, Machine } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { call } from '../../server/api'
import { askAgain, useServer } from '../../server/queries'
import { Card, Checkbox, Section, Select } from '../../ui'
import { useMachines, useMachineWords } from './machines'
import styles from './proxmox.module.css'

interface Config {
  own?: string | null
  protected?: string[]
}

function Choices({ app, machines, config }: { app: App; machines: Machine[]; config: Config }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { kind } = useMachineWords()
  const { own = null, protected: kept = [] } = config
  const save = (next: Config) =>
    void attempt(t('machines.failed.settings'), async () => {
      const settings = { own, protected: kept, ...next }
      await call('PATCH', `/apps/${app.id}`, { settings })
      await askAgain('/apps', `/apps/${app.id}/reads`)
    })
  return (
    <>
      <Section title={t('machines.ownTitle')}>
        <Select
          label={t('hostGuide.host.own')}
          help={t('machines.ownHelp')}
          value={own ?? ''}
          onChange={(next) => {
            save({ own: next || null })
          }}
          options={[
            { value: '', label: t('hostGuide.host.elsewhere') },
            ...machines.map((one) => ({ value: one.id, label: `${one.name}, ${kind(one)}` })),
          ]}
        />
      </Section>
      <Section title={t('machines.protection')} description={t('machines.protectionText')}>
        <Card>
          <div className={styles.checks}>
            {machines.map((one) => (
              <Checkbox
                key={one.id}
                label={one.name}
                hint={one.id === own ? t('machines.isOwn') : kind(one)}
                checked={one.id === own || kept.includes(one.id)}
                disabled={one.id === own}
                onChange={(on) => {
                  save({
                    protected: on ? [...kept, one.id] : kept.filter((id) => id !== one.id),
                  })
                }}
              />
            ))}
          </div>
        </Card>
      </Section>
    </>
  )
}

/** Machines that others depend on. Stopping one of them asks for more. */
export function ProtectionTab({ app }: { app: App }) {
  const { t } = useTranslation()
  const machines = useMachines(app)
  const settings = useServer<AppSettings>(`/apps/${app.id}/settings`)
  return (
    <Loaded from={settings}>
      {(data) => (
        <Loaded from={machines}>
          {({ machines: all }) =>
            all.length === 0 ? (
              <p className={styles.explain}>{t('machines.none')}</p>
            ) : (
              <Choices app={app} machines={all} config={data.settings} />
            )
          }
        </Loaded>
      )}
    </Loaded>
  )
}
