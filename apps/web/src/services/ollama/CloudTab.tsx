import type { App, CloudAccount, CloudRange, CloudUse } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { dayIn, moneyIn, numberIn, useLocale } from '../../i18n/format'
import { Button, buttonClass, Card, Chart, ConfirmDialog, Row, Section, Select } from '../../ui'
import { actConfirmed, useRead } from '../service'
import styles from './ollama.module.css'

const ranges = ['24h', '7d', '30d'] as const satisfies readonly CloudRange[]

/** The account at ollama.com that this Ollama uses, what is left in it and what was used. */
export function CloudTab({ app }: { app: App }) {
  const { t } = useTranslation()
  const [waiting, setWaiting] = useState(false)
  // Signing in happens in another tab, and nobody tells us when it is done.
  const account = useRead<CloudAccount>(app, 'account', {}, waiting ? { every: 3 } : {})
  if (waiting && account.data?.account.state === 'in') setWaiting(false)
  return (
    <Loaded from={account}>
      {({ isOff, offBy, account: who }) => (
        <>
          <Section title={t('cloud.account')} description={t('cloud.accountText')}>
            <Card>
              {isOff && (
                <Row
                  title={t('cloud.off')}
                  description={t(`cloud.offBy.${offBy === 'nobody' ? 'both' : offBy}`)}
                />
              )}
              <Account
                app={app}
                who={who}
                waiting={waiting}
                onSignIn={() => {
                  setWaiting(true)
                }}
              />
            </Card>
          </Section>
          {who.state === 'in' && !isOff && <Use app={app} />}
        </>
      )}
    </Loaded>
  )
}

function Account({
  app,
  who,
  waiting,
  onSignIn,
}: {
  app: App
  who: CloudAccount['account']
  waiting: boolean
  onSignIn: () => void
}) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const [asking, setAsking] = useState(false)
  const close = () => {
    setAsking(false)
  }
  if (who.state === 'unknown') {
    return (
      <Row title={t('cloud.unknown')} description={t('cloud.unknownText', { name: app.name })} />
    )
  }
  if (who.state === 'out') {
    return (
      <Row
        title={t('cloud.out')}
        description={t(waiting ? 'cloud.waiting' : 'cloud.outText')}
        end={
          who.signIn && (
            <a
              className={buttonClass({ size: 'small' })}
              href={who.signIn}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onSignIn}
            >
              {t('cloud.signIn')}
            </a>
          )
        }
      />
    )
  }
  return (
    <>
      <Row
        title={who.name}
        description={who.email}
        value={who.plan && t('cloud.plan', { plan: who.plan })}
        end={
          <Button
            size="small"
            onClick={() => {
              setAsking(true)
            }}
          >
            {t('cloud.signOut')}
          </Button>
        }
      />
      <ConfirmDialog
        open={asking}
        onClose={close}
        title={t('cloud.signOutAsk', { name: app.name })}
        description={t('cloud.signOutText')}
        confirm={t('cloud.signOut')}
        onConfirm={() => {
          close()
          void attempt(t('cloud.notSignedOut'), () =>
            actConfirmed(app, { action: 'account.signout', object: 'ollama.com' }, {}),
          )
        }}
      />
    </>
  )
}

function Use({ app }: { app: App }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const [range, setRange] = useState<CloudRange>('7d')
  const use = useRead<CloudUse>(app, 'use', { range }, { keep: true })
  const money = (value: number) => moneyIn(locale, value)
  const left = (value: number) => t('cloud.percent', { value: numberIn(locale, value) })
  return (
    <Loaded from={use}>
      {({ included, bought, total, steps, models }) => (
        <>
          <Section title={t('cloud.credits')}>
            <Card>
              {included.kind === 'credits' ? (
                <Row
                  title={t('cloud.included')}
                  description={t('cloud.until', { date: dayIn(locale, included.until) })}
                  value={t('cloud.leftOf', { left: money(included.left), of: money(included.of) })}
                />
              ) : (
                <>
                  <Row
                    title={t('cloud.session')}
                    description={t('cloud.resets', {
                      date: dayIn(locale, included.session.resetsAt),
                    })}
                    value={left(included.session.left)}
                  />
                  <Row
                    title={t('cloud.weekly')}
                    description={t('cloud.resets', {
                      date: dayIn(locale, included.weekly.resetsAt),
                    })}
                    value={left(included.weekly.left)}
                  />
                </>
              )}
              <Row
                title={t('cloud.bought')}
                description={t('cloud.boughtText')}
                value={money(bought)}
              />
            </Card>
          </Section>
          <Section title={t('cloud.use')} description={t('cloud.useText')}>
            <div className={styles.range}>
              <Select<CloudRange>
                label={t('cloud.range')}
                value={range}
                onChange={setRange}
                options={ranges.map((value) => ({ value, label: t(`cloud.ranges.${value}`) }))}
              />
            </div>
            {total.requests === 0 ? (
              <p className={styles.nothing}>{t('cloud.unused')}</p>
            ) : (
              <>
                <Chart
                  label={t('cloud.requests')}
                  times={steps.map(({ from }) => Date.parse(from) / 1000)}
                  series={[
                    {
                      label: t('cloud.requests'),
                      values: steps.map(({ requests }) => requests),
                    },
                  ]}
                  format={(value) => numberIn(locale, value)}
                />
                <Card>
                  {models.map(({ name, requests, value, read, written }) => (
                    <Row
                      key={name}
                      title={name}
                      description={t('cloud.tokens', {
                        ...{ requests: numberIn(locale, requests), read: numberIn(locale, read) },
                        written: numberIn(locale, written),
                      })}
                      value={value === null ? undefined : money(value)}
                    />
                  ))}
                </Card>
              </>
            )}
          </Section>
        </>
      )}
    </Loaded>
  )
}
