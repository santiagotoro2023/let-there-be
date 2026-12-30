import type { App, NewPlace, Pairing, WebServer, WebWish } from '@let-there-be/shared'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { call } from '../../server/api'
import { Review } from '../../services/nginx/Review'
import { formOf, newDraft } from '../../services/nginx/siteDraft'
import { SiteFields } from '../../services/nginx/SiteFields'
import { useRead } from '../../services/service'
import { buttonClass, cx, Disclosure, Icon, Notice } from '../../ui'
import { NotFoundPage } from '../errors/ErrorPages'
import { Choices } from '../setup/Choices'
import { GuideFrame } from '../setup/GuideFrame'
import frame from '../setup/setup.module.css'
import { nginxGuide } from './guideState'
import styles from './hosts.module.css'
import { Making } from './Making'
import { PairingLine } from './PairingLine'
import { useHostApps, usePlace, WithHost, type HostWays } from './place'

const { use: useGuide, change, clear } = nginxGuide

const steps = ['where', 'machine', 'site'] as const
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
              {t(`webGuide.names.${one}`)}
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
    <Link to="/add" className={buttonClass({})} onClick={clear}>
      {t('hostGuide.leave')}
    </Link>
  )
}
const Back = () => {
  const { t } = useTranslation()
  return (
    <Link
      to="/guide/nginx/$step"
      params={{ step: 'where' }}
      className={buttonClass({ icon: true })}
    >
      <Icon name="arrow-left" size={16} />
      {t('setup.back')}
    </Link>
  )
}

function WhereStep({ go }: { go: Go }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const [host] = useHostApps()
  const { way, pairing } = useGuide()
  const [clicked, setChosen] = useState(way)
  const chosen = clicked ?? (host ? 'new' : 'line')
  return (
    <GuideFrame
      step="where"
      head={<StepNames step="where" />}
      title={t('webGuide.where.title')}
      why={t('webGuide.where.why')}
      back={<Leave />}
      onNext={async () => {
        if (chosen === 'new' || pairing) {
          change({ way: chosen })
          go('machine')
          return
        }
        await attempt(t('hostGuide.noLine'), async () => {
          const made = await call<Pairing>('POST', '/hosts/pairings', { module: 'nginx' })
          change({ way: chosen, pairing: made.id })
          go('machine')
        })
      }}
    >
      <Choices<'new' | 'line'>
        label={t('webGuide.where.title')}
        value={chosen}
        onChange={setChosen}
        options={[
          {
            value: 'new',
            title: host
              ? t('webGuide.where.new', { name: host.name })
              : t('webGuide.where.newPlain'),
            text: t(host ? 'webGuide.where.newText' : 'vpnGuide.where.newNone'),
            disabled: !host,
          },
          {
            value: 'line',
            title: t('vpnGuide.where.line'),
            text: t('webGuide.where.lineText'),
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
    change({ app })
    go('site')
  })
  return (
    <GuideFrame
      step="line"
      head={<StepNames step="machine" />}
      title={t('vpnGuide.line.title')}
      why={t('webGuide.line.why')}
      back={<Back />}
    >
      <PairingLine
        id={pairing}
        wanted={{ module: 'nginx' }}
        how={(['shell', 'paste', 'yes'] as const).map((one) => t(`vpnGuide.line.how.${one}`))}
        waiting={t('vpnGuide.line.waiting')}
        onRenew={(id) => {
          change({ pairing: id })
        }}
        onJoined={joined}
      />
    </GuideFrame>
  )
}

function PlaceForm({ host, from }: { host: App; from: HostWays }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const place = usePlace(from, 'gateway')
  if (!place.isPossible) {
    return (
      <GuideFrame
        step="new"
        head={<StepNames step="machine" />}
        title={t('place.title')}
        back={<Back />}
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
      why={t('webGuide.new.why')}
      back={<Back />}
      next={t('place.make')}
      disabled={!where}
      onNext={async () => {
        if (!where) return
        const wish: NewPlace = { host: host.id, module: 'nginx', ...where }
        await attempt(t('place.failed'), async () => {
          const { task } = await call<{ task: string }>('POST', '/hosts/places', wish)
          change({ task, address: where.address.split('/')[0] })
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
  const { task, address } = useGuide()
  const [made] = useState(() => (app: string) => {
    change({ app, task: undefined })
    go('site')
  })
  const [undone] = useState(() => () => {
    change({ task: undefined })
  })
  if (task !== undefined && address !== undefined) {
    return (
      <Making
        {...{ task, address }}
        connector="nginx"
        head={<StepNames step="machine" />}
        title={t('webGuide.making')}
        back={<Leave />}
        onMade={made}
        onUndone={undone}
      />
    )
  }
  return <WithHost host={host}>{(from) => <PlaceForm host={host} from={from} />}</WithHost>
}

function SiteForm({ app, server }: { app: App; server: WebServer }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [draft, setDraft] = useState(() => newDraft(server.networks))
  const [wish, setWish] = useState<WebWish>()
  const form = formOf(draft)
  return (
    <GuideFrame
      step="site"
      head={<StepNames step="site" />}
      title={t('webGuide.site.title')}
      why={t('webGuide.site.why', { address: new URL(app.address).hostname })}
      back={
        <Link to="/a/$app" params={{ app: app.id }} className={buttonClass({})} onClick={clear}>
          {t('vpnGuide.device.later')}
        </Link>
      }
      next={t('web.look')}
      disabled={!form}
      onNext={() => {
        if (form) setWish({ form, file: null })
      }}
    >
      <SiteFields
        app={app}
        draft={draft}
        onChange={(next) => {
          setDraft({ ...draft, ...next })
        }}
      />
      {wish && (
        <Review
          app={app}
          wish={wish}
          onClose={() => {
            setWish(undefined)
          }}
          onDone={() => {
            // There stands the question whether everything still works.
            void navigate({ to: '/a/$app', params: { app: app.id } }).then(clear)
          }}
        />
      )}
    </GuideFrame>
  )
}

function SiteStep({ app }: { app: App }) {
  const server = useRead<WebServer>(app, 'server')
  return <Loaded from={server}>{(found) => <SiteForm app={app} server={found} />}</Loaded>
}

/** From nothing to the first app with a name, one question per page (docs/services/nginx.md). */
export function NginxGuide() {
  const { step } = useParams({ from: '/guide/nginx/$step' })
  const navigate = useNavigate()
  const [host] = useHostApps()
  const { app: own, way, pairing } = useGuide()
  const { appOf } = useApps()
  const app = appOf(own ?? '')
  const [go] = useState(() => (next: Step) => {
    void navigate({ to: '/guide/nginx/$step', params: { step: next } })
  })
  const known = steps.find((one) => one === step)
  if (!known) return <NotFoundPage />
  // Whoever opens a later page without what comes before begins at the beginning.
  if (known === 'machine' && way === 'line' && pairing)
    return <LineStep pairing={pairing} go={go} />
  if (known === 'machine' && way === 'new' && host) return <NewStep host={host} go={go} />
  if (known === 'site' && app) return <SiteStep app={app} />
  return <WhereStep go={go} />
}
