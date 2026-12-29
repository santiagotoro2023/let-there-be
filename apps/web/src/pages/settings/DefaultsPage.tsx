import type { DefaultsChange, EveryonesDefaults, PreferenceKey } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { readPreferences, usePreferences } from '../../app/preferences'
import { useProblems } from '../../app/problems'
import { Stage } from '../../app/shell'
import { call } from '../../server/api'
import { askAgain, useServer } from '../../server/queries'
import { Button, Card, Row, Section, Switch, toast } from '../../ui'
import { settingKeys, useSettingWords } from './settingWords'

/** Where the look ends and the sidebar begins. */
const places = settingKeys.indexOf('railNames')
const behaviour = settingKeys.indexOf('start')
const parts = [
  { id: 'look', keys: settingKeys.slice(0, places) },
  { id: 'places', keys: settingKeys.slice(places, behaviour) },
  { id: 'behaviour', keys: settingKeys.slice(behaviour) },
] as const

/** What everybody begins with, taken from one's own settings (docs/CUSTOMISING.md section 1). */
export function DefaultsPage() {
  return (
    <Loaded from={useServer<EveryonesDefaults>('/defaults')}>
      {(data) => <Defaults {...data} />}
    </Loaded>
  )
}

function Defaults({ preferences, locked }: EveryonesDefaults) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { nameOf, valueOf } = useSettingWords()
  const mine = usePreferences()
  const now = readPreferences(preferences)
  const differs = (key: PreferenceKey) => JSON.stringify(mine[key]) !== JSON.stringify(now[key])

  const change = (next: DefaultsChange) =>
    attempt(t('defaults.notSaved'), async () => {
      await call('PATCH', '/defaults', next)
      await askAgain('/defaults')
    })
  const take = async (keys: readonly PreferenceKey[]) => {
    const picked = keys.filter(differs)
    const before = Object.fromEntries(picked.map((key) => [key, preferences[key] ?? null]))
    const next = Object.fromEntries(picked.map((key) => [key, mine[key]]))
    if (await change({ preferences: next })) {
      toast.done(t('defaults.saved'), { undo: () => void change({ preferences: before }) })
    }
  }

  return (
    <Stage
      width="settings"
      title={t('settings.pages.defaults')}
      description={t('defaults.text')}
      actions={
        <Button disabled={!settingKeys.some(differs)} onClick={() => void take(settingKeys)}>
          {t('defaults.takeAll')}
        </Button>
      }
    >
      {parts.map(({ id, keys }) => (
        <Section key={id} title={t(`defaults.parts.${id}`)}>
          <Card>
            {keys.map((key) => (
              <Row
                key={key}
                title={nameOf(key)}
                description={valueOf(key, now)}
                changed={
                  preferences[key] === undefined
                    ? undefined
                    : {
                        label: t('appearance.reset', { name: nameOf(key) }),
                        onReset: () => void change({ preferences: { [key]: null } }),
                      }
                }
                end={
                  <>
                    {differs(key) && (
                      <Button size="small" onClick={() => void take([key])}>
                        {t('defaults.take', { value: short(valueOf(key, mine)) })}
                      </Button>
                    )}
                    <span aria-hidden="true">{t('defaults.fixed')}</span>
                    <Switch
                      label={t('defaults.fix', { name: nameOf(key) })}
                      checked={locked.includes(key)}
                      onChange={(on) =>
                        void change({
                          locked: on ? [...locked, key] : locked.filter((one) => one !== key),
                        })
                      }
                    />
                  </>
                }
              />
            ))}
          </Card>
        </Section>
      ))}
    </Stage>
  )
}

/** A list of ten names does not fit on a button. */
const short = (value: string): string => (value.length > 24 ? `${value.slice(0, 22)}…` : value)
