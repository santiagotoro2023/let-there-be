import type { App, NewPlace, Pairing, VpnServer } from '@let-there-be/shared'
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { useViewer } from '../../app/session'
import { call } from '../../server/api'
import { act, ask, tell, useRead } from '../../services/service'
import { isAddress, isHostName } from '../../services/wireguard/addresses'
import { DeviceFileContent, type System } from '../../services/wireguard/DeviceFile'
import { emptyDraft, deviceWish } from '../../services/wireguard/DeviceFields'
import { Button, buttonClass, cx, Disclosure, Icon, Notice, RadioGroup, TextField } from '../../ui'
import { NotFoundPage } from '../errors/ErrorPages'
import { Choices } from '../setup/Choices'
import { GuideFrame } from '../setup/GuideFrame'
import frame from '../setup/setup.module.css'
import styles from './hosts.module.css'
import { PairingLine } from './PairingLine'
import { useHostApps, usePlace, WithHost, type HostWays } from './place'
import { Making } from './Making'
import { vpnGuide } from './guideState'

const { use: useVpnGuide, change: changeVpnGuide, clear: clearVpnGuide } = vpnGuide

const steps = ['where', 'machine', 'outside', 'device'] as const
type Step = (typeof steps)[number]
type Go = (step: Step) => void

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
              {t(`vpnGuide.names.${one}`)}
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
    <Link to="/add" className={buttonClass({})} onClick={clearVpnGuide}>
      {t('hostGuide.leave')}
    </Link>
  )
}
const Back = ({ to }: { to: Step }) => {
  const { t } = useTranslation()
  return (
    <Link to="/guide/wireguard/$step" params={{ step: to }} className={buttonClass({ icon: true })}>
      <Icon name="arrow-left" size={16} />
      {t('setup.back')}
    </Link>
  )
}

function WhereStep({ go }: { go: Go }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const [host] = useHostApps()
  const { way, pairing } = useVpnGuide()
  const [clicked, setChosen] = useState(way)
  const chosen = clicked ?? (host ? 'new' : 'line')
  return (
    <GuideFrame
      step="where"
      head={<StepNames step="where" />}
      title={t('vpnGuide.where.title')}
      why={t('vpnGuide.where.why')}
      back={<Leave />}
      onNext={async () => {
        if (chosen === 'new' || pairing) {
          changeVpnGuide({ way: chosen })
          go('machine')
          return
        }
        await attempt(t('hostGuide.noLine'), async () => {
          const made = await call<Pairing>('POST', '/hosts/pairings', { module: 'wireguard' })
          changeVpnGuide({ way: chosen, pairing: made.id })
          go('machine')
        })
      }}
    >
      <Choices<'new' | 'line'>
        label={t('vpnGuide.where.title')}
        value={chosen}
        onChange={setChosen}
        options={[
          {
            value: 'new',
            title: host
              ? t('vpnGuide.where.new', { name: host.name })
              : t('vpnGuide.where.newPlain'),
            text: t(host ? 'vpnGuide.where.newText' : 'vpnGuide.where.newNone'),
            disabled: !host,
          },
          {
            value: 'line',
            title: t('vpnGuide.where.line'),
            text: t('vpnGuide.where.lineText'),
          },
        ]}
      />
      {!host && (
        <p>
          <Link to="/guide/proxmox/$step" params={{ step: 'rights' }}>
            {t('hostGuide.begin')}
          </Link>
        </p>
      )}
    </GuideFrame>
  )
}

function LineStep({ pairing, go }: { pairing: string; go: Go }) {
  const { t } = useTranslation()
  const [joined] = useState(() => (app: string) => {
    changeVpnGuide({ app })
    go('outside')
  })
  return (
    <GuideFrame
      step="line"
      head={<StepNames step="machine" />}
      title={t('vpnGuide.line.title')}
      why={t('vpnGuide.line.why')}
      back={<Back to="where" />}
    >
      <PairingLine
        id={pairing}
        wanted={{ module: 'wireguard' }}
        how={(['shell', 'paste', 'yes'] as const).map((one) => t(`vpnGuide.line.how.${one}`))}
        waiting={t('vpnGuide.line.waiting')}
        onRenew={(id) => {
          changeVpnGuide({ pairing: id })
        }}
        onJoined={joined}
      />
    </GuideFrame>
  )
}

function PlaceForm({ host, from }: { host: App; from: HostWays }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const place = usePlace(from, 'vpn')
  if (!place.isPossible) {
    return (
      <GuideFrame
        step="new"
        head={<StepNames step="machine" />}
        title={t('place.title')}
        back={<Back to="where" />}
      >
        <Notice title={t('place.cannot')} text={t('place.cannotText')} />
      </GuideFrame>
    )
  }
  const { where, name, address, more } = place
  return (
    <GuideFrame
      step="new"
      head={<StepNames step="machine" />}
      title={t('place.title')}
      why={t('vpnGuide.new.why')}
      back={<Back to="where" />}
      next={t('place.make')}
      disabled={!where}
      onNext={async () => {
        if (!where) return
        const wish: NewPlace = { host: host.id, module: 'wireguard', ...where }
        await attempt(t('place.failed'), async () => {
          const { task } = await call<{ task: string }>('POST', '/hosts/places', wish)
          changeVpnGuide({ task, address: where.address.split('/')[0] })
        })
      }}
    >
      {name}
      {address}
      <Disclosure label={t('vpn.more')}>
        <div className={styles.fields}>{more}</div>
      </Disclosure>
    </GuideFrame>
  )
}

function NewStep({ host, go }: { host: App; go: Go }) {
  const { t } = useTranslation()
  const { task, address } = useVpnGuide()
  const [made] = useState(() => (app: string) => {
    changeVpnGuide({ app, task: undefined })
    go('outside')
  })
  const [undone] = useState(() => () => {
    changeVpnGuide({ task: undefined })
  })
  if (task !== undefined && address !== undefined) {
    return (
      <Making
        {...{ task, address }}
        connector="wireguard"
        head={<StepNames step="machine" />}
        title={t('vpnGuide.making.title')}
        back={<Leave />}
        onMade={made}
        onUndone={undone}
      />
    )
  }
  return <WithHost host={host}>{(from) => <PlaceForm host={host} from={from} />}</WithHost>
}

function OutsideForm({ app, server, go }: { app: App; server: VpnServer; go: Go }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { digest, port, resolvers, networks, endpoint, dns, routes } = server
  const [name, setName] = useState(endpoint)
  const [looking, setLooking] = useState(false)
  const [isShared, setShared] = useState(false)
  const home = networks[0]
  const [through, setThrough] = useState<'home' | 'all'>(
    endpoint !== '' && routes.length === 0 ? 'all' : home ? 'home' : 'all',
  )
  const typed = name.trim()
  const bad = typed !== '' && !isAddress(typed) && !isHostName(typed)
  const look = async () => {
    setLooking(true)
    await attempt(t('vpn.outside.failed'), async () => {
      const found = await ask<{ address: string; isShared: boolean }>(app, 'outside', {})
      setName(found.address)
      setShared(found.isShared)
    })
    setLooking(false)
  }
  return (
    <GuideFrame
      step="outside"
      head={<StepNames step="outside" />}
      title={t('vpnGuide.outside.title')}
      why={t('vpnGuide.outside.why')}
      back={<Leave />}
      disabled={!typed || bad}
      onNext={async () => {
        const own = server.addresses.map((one) => ownNetwork(one)).filter((one) => one !== '')
        const advice = {
          ...{ digest, endpoint: typed },
          dns: dns.length > 0 ? dns : resolvers,
          routes: through === 'all' || !home ? [] : [...new Set([...own, ...networks])],
        }
        const worked = await attempt(t('vpn.failed.server'), () =>
          act(app, 'server.advice', advice),
        )
        if (worked) go('device')
      }}
    >
      <TextField
        label={t('vpn.endpoint')}
        help={t('vpnGuide.outside.nameHelp')}
        error={bad ? t('vpn.badName') : undefined}
        code
        autoComplete="off"
        value={name}
        onChange={(event) => {
          setName(event.target.value)
        }}
      />
      <div>
        <Button busy={looking} onClick={() => void look()}>
          {t('vpnGuide.outside.look')}
        </Button>
      </div>
      {isShared && (
        <Notice title={t('vpnGuide.outside.shared')} text={t('vpnGuide.outside.sharedText')} />
      )}
      <RadioGroup
        label={t('vpnGuide.outside.through')}
        value={through}
        onChange={setThrough}
        options={(home ? (['home', 'all'] as const) : (['all'] as const)).map((value) => ({
          value,
          label: t(`vpnGuide.outside.throughs.${value}`),
          hint: t(`vpnGuide.outside.throughText.${value}`),
        }))}
      />
      <Notice
        title={t('vpn.outside.router')}
        text={t('vpn.outside.routerText', { port, address: new URL(app.address).hostname })}
      />
    </GuideFrame>
  )
}

/** `10.94.17.1/24` stands in `10.94.17.0/24`. Only for the kind that we make ourselves. */
const ownNetwork = (address: string) =>
  /^[\d.]+\/24$/.test(address) ? address.replace(/\.\d+\/24$/, '.0/24') : ''

function OutsideStep({ app, go }: { app: App; go: Go }) {
  const server = useRead<VpnServer>(app, 'server')
  return (
    <Loaded from={server}>{(found) => <OutsideForm app={app} server={found} go={go} />}</Loaded>
  )
}

function DeviceStep({ app }: { app: App }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { me } = useViewer()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [made, setMade] = useState<{ name: string; text: string }>()
  const [system, setSystem] = useState<System>('phone')
  if (made) {
    return (
      <GuideFrame
        step="file"
        head={<StepNames step="device" />}
        title={t('vpn.file.title', { name: made.name })}
        why={t('vpn.file.text')}
        next={t('vpn.file.done')}
        onNext={async () => {
          clearVpnGuide()
          await navigate({ to: '/a/$app', params: { app: app.id } })
        }}
      >
        <DeviceFileContent
          device={made.name}
          text={made.text}
          system={system}
          onSystem={setSystem}
        />
      </GuideFrame>
    )
  }
  return (
    <GuideFrame
      step="device"
      head={<StepNames step="device" />}
      title={t('vpnGuide.device.title')}
      why={t('vpnGuide.device.why')}
      back={<Back to="outside" />}
      aside={
        <Link
          to="/a/$app"
          params={{ app: app.id }}
          className={buttonClass({})}
          onClick={clearVpnGuide}
        >
          {t('vpnGuide.device.later')}
        </Link>
      }
      next={t('vpn.add')}
      disabled={!name.trim()}
      onNext={async () => {
        await attempt(t('vpn.failed.add'), async () => {
          const wish = deviceWish({ ...emptyDraft, name, person: me.displayName })
          const text = await tell(app, 'device.add', { ...wish, on: true })
          setMade({ name: wish.name, text })
        })
      }}
    >
      <TextField
        label={t('vpn.name')}
        placeholder={t('vpn.nameExample')}
        maxLength={60}
        autoComplete="off"
        value={name}
        onChange={(event) => {
          setName(event.target.value)
        }}
      />
    </GuideFrame>
  )
}

/** From nothing to the first device that comes in, one question per page (docs/services/vpn.md). */
export function VpnGuide() {
  const { step } = useParams({ from: '/guide/wireguard/$step' })
  const { app: given } = useSearch({ from: '/guide/wireguard/$step' })
  const navigate = useNavigate()
  const [host] = useHostApps()
  const { app: own, way, pairing } = useVpnGuide()
  const { appOf } = useApps()
  const app = appOf(given ?? own ?? '')
  const [go] = useState(() => (next: Step) => {
    void navigate({
      to: '/guide/wireguard/$step',
      params: { step: next },
      search: given === undefined ? {} : { app: given },
    })
  })
  const known = steps.find((one) => one === step)
  if (!known) return <NotFoundPage />
  // Whoever opens a later page without what comes before begins at the beginning.
  if (known === 'machine' && way === 'line' && pairing)
    return <LineStep pairing={pairing} go={go} />
  if (known === 'machine' && way === 'new' && host) return <NewStep host={host} go={go} />
  if (known === 'outside' && app) return <OutsideStep app={app} go={go} />
  if (known === 'device' && app) return <DeviceStep app={app} />
  return <WhereStep go={go} />
}
