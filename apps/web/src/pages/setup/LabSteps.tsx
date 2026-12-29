import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { startTour } from '../../app/tour/tour'
import { logoOf } from '../../art/appLogos'
import { useLocale } from '../../i18n/format'
import { addressOf, catalogue } from '../../sample/catalogue'
import { hosts } from '../../sample/lab'
import { changeSetup, useSetup } from '../../sample/setup'
import { install, useTasks } from '../../sample/tasks'
import {
  Button,
  buttonClass,
  Icon,
  linkClass,
  LogoTile,
  Meter,
  Notice,
  Select,
  TextField,
} from '../../ui'
import { InstallSteps } from '../apps/InstallSteps'
import { useDevicesHelp } from '../apps/OnYourDevices'
import { AddHostSheet } from '../lab/HostsPage'
import { Choices } from './Choices'
import styles from './setup.module.css'
import { SetupFrame } from './SetupFrame'

export function HostStep() {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const { host, mode } = useSetup()
  const [adding, setAdding] = useState(false)
  const number = new Intl.NumberFormat(locale)
  const [found] = hosts
  return (
    <SetupFrame
      step="host"
      title={t('setup.host.title')}
      why={t('setup.host.why')}
      skip
      {...(host === 'proxmox' && mode !== 'later' && { next: t('setup.host.good') })}
      onNext={() => {
        if (host !== 'none') return true
        // Without a machine of its own there is nothing to store, publish or install.
        changeSetup({ mode: 'later', hidden: ['host', 'data', 'domain'] })
        void navigate({ to: '/add' })
        return false
      }}
    >
      <Choices
        label={t('setup.host.title')}
        value={host}
        onChange={(next) => {
          changeSetup({ host: next })
        }}
        options={[
          {
            value: 'proxmox',
            title: t('setup.host.proxmox', { name: found?.id }),
            text: t('setup.host.proxmoxText'),
          },
          { value: 'here', title: t('setup.host.here'), text: t('setup.host.hereText') },
          { value: 'none', title: t('setup.host.none'), text: t('setup.host.noneText') },
        ]}
      />
      {host === 'proxmox' && found && (
        <div className={styles.meters}>
          <h2 className={styles.name}>{t('setup.host.room', { host: found.id })}</h2>
          <Meter
            label={t('home.processor')}
            value={found.processor}
            max={100}
            amount={t('machines.cores', { count: found.cores })}
          />
          <Meter
            label={t('home.memory')}
            value={found.memory.used}
            max={found.memory.total}
            amount={t('hosts.free', {
              free: number.format(found.memory.total - found.memory.used),
              total: number.format(found.memory.total),
              unit: 'GiB',
            })}
          />
          <Meter
            label={t('apps.disk')}
            value={found.disk.used}
            max={found.disk.total}
            amount={t('hosts.free', {
              free: number.format(found.disk.total - found.disk.used),
              total: number.format(found.disk.total),
              unit: 'GB',
            })}
          />
        </div>
      )}
      <p>
        <button
          type="button"
          className={linkClass}
          onClick={() => {
            setAdding(true)
          }}
        >
          {t('setup.host.another')}
        </button>
      </p>
      {adding && (
        <AddHostSheet
          onClose={() => {
            setAdding(false)
          }}
        />
      )}
    </SetupFrame>
  )
}

const disks = ['tank', 'local', 'backup'] as const

export function DataStep() {
  const { t } = useTranslation()
  const { data, backups } = useSetup()
  const options = disks.map((value) => ({ value, label: t(`setup.data.disks.${value}`) }))
  return (
    <SetupFrame step="data" title={t('setup.data.title')} why={t('setup.data.why')} skip>
      <Select
        label={t('setup.data.data')}
        value={data}
        onChange={(next) => {
          changeSetup({ data: next })
        }}
        options={options}
      />
      <Select
        label={t('setup.data.backups')}
        help={t('setup.data.backupsHelp')}
        value={backups}
        onChange={(next) => {
          changeSetup({ backups: next })
        }}
        options={options}
      />
      {data === backups && <Notice title={t('setup.data.same')} text={t('setup.data.sameText')} />}
    </SetupFrame>
  )
}

const providers = ['cloudflare', 'hetzner', 'infomaniak', 'other'] as const

export function DomainStep() {
  const { t } = useTranslation()
  const { domain: before } = useSetup()
  const [domain, setDomain] = useState(before)
  const [provider, setProvider] = useState<(typeof providers)[number]>('cloudflare')
  const [token, setToken] = useState('')
  const [state, setState] = useState<'asking' | 'testing' | 'refused' | 'works'>(
    before ? 'works' : 'asking',
  )
  const waiting = useRef(0)
  useEffect(
    () => () => {
      window.clearTimeout(waiting.current)
    },
    [],
  )
  const valid = /^([a-z\d]([a-z\d-]*[a-z\d])?\.)+[a-z]{2,}$/i.test(domain.trim())
  const works = state === 'works'
  return (
    <SetupFrame
      step="domain"
      title={t('setup.domain.title')}
      why={t('setup.domain.why')}
      skip
      disabled={!works && (!valid || !token)}
      busy={state === 'testing'}
      {...(!works && { next: t('setup.domain.test') })}
      onNext={() => {
        if (works) {
          changeSetup({ domain: domain.trim() })
          return true
        }
        setState('testing')
        waiting.current = window.setTimeout(() => {
          // In the prototype, a domain that ends in .invalid shows the refusal.
          setState(domain.trim().endsWith('.invalid') ? 'refused' : 'works')
          setToken('')
        }, 1200)
        return false
      }}
    >
      <TextField
        label={t('setup.domain.domain')}
        code
        placeholder="example.ch"
        value={domain}
        onChange={(event) => {
          setDomain(event.target.value)
          setState('asking')
        }}
      />
      {works ? (
        <Notice title={t('setup.domain.works')} text={t('setup.domain.worksText')} />
      ) : (
        <>
          <Select
            label={t('setup.domain.provider')}
            value={provider}
            onChange={setProvider}
            options={providers.map((value) => ({
              value,
              label: t(`setup.domain.providers.${value}`),
            }))}
          />
          <TextField
            label={t('setup.domain.token')}
            help={t('setup.domain.tokenHelp')}
            type="password"
            autoComplete="off"
            value={token}
            error={state === 'refused' ? t('setup.domain.refused') : undefined}
            onChange={(event) => {
              setToken(event.target.value)
              setState('asking')
            }}
          />
          <p className={styles.text}>{t('setup.domain.without')}</p>
        </>
      )}
    </SetupFrame>
  )
}

const firstApps = [
  'jellyfin',
  'immich',
  'paperless',
  'nextcloud',
  'vaultwarden',
  'adguard',
  'home-assistant',
  'ollama',
]

export function FirstAppStep() {
  const { t } = useTranslation()
  const { language } = useLanguage()
  const { app, domain } = useSetup()
  const entries = firstApps.flatMap((id) => catalogue.find((entry) => entry.id === id) ?? [])
  const entry = entries.find(({ id }) => id === app)
  return (
    <SetupFrame
      step="app"
      title={t('setup.app.title')}
      why={t('setup.app.why')}
      skip
      disabled={!entry}
      next={entry ? t('apps.installName', { name: entry.name }) : t('apps.install')}
      onNext={() => {
        if (!entry) return false
        const { id, name } = entry
        install({ app: id, name, address: addressOf(id, domain) })
        return true
      }}
    >
      <Choices
        two
        label={t('setup.app.title')}
        value={app}
        onChange={(next) => {
          changeSetup({ app: next })
        }}
        options={entries.map(({ id, name, summary }) => ({
          value: id,
          title: name,
          text: summary[language],
          tile: <LogoTile name={name} logo={logoOf(id)} />,
        }))}
      />
      <p>
        <Link
          to="/add"
          className={linkClass}
          onClick={() => {
            changeSetup({ mode: 'later' })
          }}
        >
          {t('apps.all')}
        </Link>
      </p>
    </SetupFrame>
  )
}

function useLanguage() {
  const { i18n } = useTranslation()
  return { language: i18n.language === 'de' ? ('de' as const) : ('en' as const) }
}

/** The installation of the first app. Goes on by itself when it is done. */
export function ProgressStep() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { app } = useSetup()
  const task = useTasks().find((one) => one.app === app)
  const state = task?.state
  useEffect(() => {
    if (state === 'done') {
      changeSetup({ reached: 9 })
      void navigate({ to: '/setup/$step', params: { step: 'done' }, replace: true })
    }
    // After a reload, the prototype has forgotten its installation.
    if (!state) void navigate({ to: '/setup/$step', params: { step: 'app' }, replace: true })
  }, [state, navigate])
  if (!task) return null
  const { name, address } = task
  const failed = state === 'failed'
  return (
    <SetupFrame
      step="progress"
      title={failed ? t('progress.failed', { name }) : t('progress.running', { name })}
      why={failed ? t('progress.failedText') : t('setup.progress.why')}
      buttons={
        failed ? (
          <>
            <Link to="/setup/$step" params={{ step: 'app' }} className={buttonClass()}>
              {t('setup.progress.other')}
            </Link>
            <Button
              look="primary"
              onClick={() => {
                install({ app: task.app, name, address })
              }}
            >
              {t('progress.again')}
            </Button>
          </>
        ) : (
          <Link
            to="/"
            className={buttonClass()}
            onClick={() => {
              changeSetup({ mode: 'later' })
            }}
          >
            {t('setup.progress.leave')}
          </Link>
        )
      }
    >
      <InstallSteps task={task} />
    </SetupFrame>
  )
}

export function DoneStep() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { app, lit, domain } = useSetup()
  const [dawn] = useState(!lit)
  const entry = catalogue.find(({ id }) => id === app)
  useEffect(() => {
    changeSetup({ lit: true })
  }, [])
  const leave = () => {
    changeSetup({ mode: 'later' })
    void navigate({ to: '/' })
  }
  const name = entry?.name ?? ''
  const devices = useDevicesHelp(entry?.id ?? '', addressOf(entry?.id ?? '', domain))
  return (
    <SetupFrame
      step="done"
      title={t('setup.done.title', { name })}
      why={t(domain ? 'setup.done.why' : 'setup.done.whyNoDomain')}
      dawn={dawn}
      buttons={
        <>
          <Button look="quiet" onClick={leave}>
            {t('setup.done.leave')}
          </Button>
          <Button
            onClick={() => {
              leave()
              startTour()
            }}
          >
            {t('help.tour')}
          </Button>
          <Link
            to="/a/$app"
            params={{ app: app ?? '' }}
            className={buttonClass({ look: 'primary', icon: true })}
            onClick={() => {
              changeSetup({ mode: 'later' })
            }}
          >
            <Icon name="arrow-right" size={16} />
            {t('apps.open', { name })}
          </Link>
        </>
      }
    >
      {devices && (
        <div>
          <h2 className={styles.next}>{devices.title}</h2>
          {devices.row}
        </div>
      )}
    </SetupFrame>
  )
}
