import type { App, HostScope, HostsOverview, Machine, Pairing } from '@let-there-be/shared'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { call } from '../../server/api'
import { askAgain } from '../../server/queries'
import { useMachineWords } from '../../services/proxmox/machines'
import { useRead } from '../../services/service'
import { buttonClass, cx, Icon, LinkButton, Select } from '../../ui'
import { ConnectSheet } from '../apps/ConnectSheet'
import { useCatalogue } from '../../server/queries'
import { NotFoundPage } from '../errors/ErrorPages'
import { Choices } from '../setup/Choices'
import { GuideFrame } from '../setup/GuideFrame'
import frame from '../setup/setup.module.css'
import { HostMeters } from './HostMeters'
import styles from './hosts.module.css'
import { PairingLine } from './PairingLine'
import { changeGuide, clearGuide, useGuide } from './state'

const steps = ['rights', 'line', 'host', 'done'] as const
type Step = (typeof steps)[number]

function StepNames({ step }: { step: Step }) {
  const { t } = useTranslation()
  return (
    <nav aria-label={t('setup.steps')}>
      <ol className={frame.steps}>
        {steps.map((one) => (
          <li key={one}>
            <span
              className={cx(frame.step, one === step && frame.now)}
              {...(one === step && { 'aria-current': 'step' as const })}
            >
              {t(`hostGuide.names.${one}`)}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  )
}

const Leave = () => {
  const { t } = useTranslation()
  return (
    <Link to="/add" className={buttonClass({})}>
      {t('hostGuide.leave')}
    </Link>
  )
}
const Back = ({ to }: { to: Step }) => {
  const { t } = useTranslation()
  return (
    <Link to="/guide/proxmox/$step" params={{ step: to }} className={buttonClass({ icon: true })}>
      <Icon name="arrow-left" size={16} />
      {t('setup.back')}
    </Link>
  )
}

function RightsStep({ go }: { go: (step: Step) => void }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { scope, pairing } = useGuide()
  const [chosen, setChosen] = useState<HostScope>(scope)
  return (
    <GuideFrame
      step="rights"
      head={<StepNames step="rights" />}
      title={t('hostGuide.rights.title')}
      why={t('hostGuide.rights.why')}
      back={<Leave />}
      onNext={async () => {
        // The line before still works, as long as it stands for the same.
        if (pairing && chosen === scope) {
          go('line')
          return
        }
        await attempt(t('hostGuide.noLine'), async () => {
          const made = await call<Pairing>('POST', '/hosts/pairings', { scope: chosen })
          changeGuide({ scope: chosen, pairing: made.id })
          go('line')
        })
      }}
    >
      <Choices<HostScope>
        label={t('hostGuide.rights.title')}
        value={chosen}
        onChange={setChosen}
        options={(['own', 'whole'] as const).map((value) => ({
          value,
          title: t(`hostGuide.rights.${value}`),
          text: t(`hostGuide.rights.${value}Text`),
        }))}
      />
      <ul className={styles.promises}>
        {(['password', 'machines', 'back'] as const).map((one) => (
          <li key={one}>{t(`hostGuide.rights.promises.${one}`)}</li>
        ))}
      </ul>
    </GuideFrame>
  )
}

function LineStep({ go }: { go: (step: Step) => void }) {
  const { t } = useTranslation()
  const { pairing = '', scope } = useGuide()
  const proxmox = useCatalogue().data?.apps.find(({ id }) => id === 'proxmox')
  const [byHand, setByHand] = useState(false)
  const [joined] = useState(() => (app: string) => {
    changeGuide({ app })
    go('host')
  })
  return (
    <GuideFrame
      step="line"
      head={<StepNames step="line" />}
      title={t('hostGuide.line.title')}
      why={t('hostGuide.line.why')}
      back={<Back to="rights" />}
    >
      <PairingLine
        id={pairing}
        wanted={{ scope }}
        how={(['open', 'shell', 'paste', 'yes'] as const).map((one) =>
          t(`hostGuide.line.how.${one}`),
        )}
        waiting={t('hostGuide.line.waiting')}
        onRenew={(id) => {
          changeGuide({ pairing: id })
        }}
        onJoined={joined}
      />
      <p>
        <LinkButton
          onClick={() => {
            setByHand(true)
          }}
        >
          {t('hostGuide.line.byHand')}
        </LinkButton>
      </p>
      {byHand && proxmox && (
        <ConnectSheet
          entry={proxmox}
          onAdded={(id) => {
            changeGuide({ app: id })
            go('host')
          }}
          onClose={() => {
            setByHand(false)
          }}
        />
      )}
    </GuideFrame>
  )
}

/** Its machine is one that nobody should stop by accident. Proxmox does not know which one it is. */
const nowhere = ''

function Found({ app, go }: { app: App; go: (step: Step) => void }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { kind } = useMachineWords()
  const hosts = useRead<HostsOverview>(app, 'hosts', {}, { every: 10 })
  const machines = useRead<{ machines: Machine[] }>(app, 'machines')
  const [own, setOwn] = useState(nowhere)
  const all = machines.data?.machines ?? []
  return (
    <GuideFrame
      step="host"
      head={<StepNames step="host" />}
      title={t('hostGuide.host.title')}
      why={t('hostGuide.host.why')}
      back={<Back to="line" />}
      next={t('hostGuide.host.good')}
      disabled={!hosts.data}
      onNext={async () => {
        const worked =
          own === nowhere ||
          (await attempt(t('hostGuide.host.notSaved'), async () => {
            const settings = { own, protected: [own] }
            await call('PATCH', `/apps/${app.id}`, { settings })
            await askAgain('/apps')
          }))
        if (worked) go('done')
      }}
    >
      <Loaded from={hosts}>
        {({ nodes, storages }) => <HostMeters nodes={nodes} storages={storages} />}
      </Loaded>
      {all.length > 0 && (
        <Select
          label={t('hostGuide.host.own')}
          help={t('hostGuide.host.ownText')}
          value={own}
          onChange={setOwn}
          options={[
            { value: nowhere, label: t('hostGuide.host.elsewhere') },
            ...all.map((machine) => ({
              value: machine.id,
              label: `${machine.name}, ${kind(machine)}`,
            })),
          ]}
        />
      )}
    </GuideFrame>
  )
}

function DoneStep({ app }: { app: App }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data } = useRead<{ machines: Machine[] }>(app, 'machines')
  const count = data?.machines.length ?? 0
  return (
    <GuideFrame
      step="done"
      head={<StepNames step="done" />}
      title={t('hostGuide.done.title')}
      why={count > 0 ? t('hostGuide.done.why', { count }) : t('hostGuide.done.whyEmpty')}
      next={count > 0 ? t('hostGuide.done.machines') : t('machines.new')}
      back={
        <Link to="/add" className={buttonClass({})} onClick={clearGuide}>
          {t('hostGuide.done.more')}
        </Link>
      }
      onNext={async () => {
        clearGuide()
        const _splat = count > 0 ? '' : 'new'
        await navigate({ to: '/a/$app/$', params: { app: app.id, _splat } })
      }}
    />
  )
}

/** Connects a Proxmox host, one question per page (docs/SCREENS.md section 6). */
export function HostGuide() {
  const { step } = useParams({ from: '/guide/proxmox/$step' })
  const navigate = useNavigate()
  const { app: id, pairing } = useGuide()
  const { appOf } = useApps()
  const app = id === undefined ? undefined : appOf(id)
  const [go] = useState(() => (next: Step) => {
    void navigate({ to: '/guide/proxmox/$step', params: { step: next } })
  })
  const known = steps.find((one) => one === step)
  if (!known) return <NotFoundPage />
  // Whoever opens a later page without what comes before begins at the beginning.
  if (known === 'line' && pairing !== undefined) return <LineStep go={go} />
  if (known === 'host' && app) return <Found app={app} go={go} />
  if (known === 'done' && app) return <DoneStep app={app} />
  return <RightsStep go={go} />
}
