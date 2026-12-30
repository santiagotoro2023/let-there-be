import type {
  App,
  HelperView,
  HostCard,
  LanguageModel,
  NewPlace,
  OllamaServer,
  Pairing,
  TaskDetails,
} from '@let-there-be/shared'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { TaskSteps } from '../../app/tasks/TasksSheet'
import { sizeIn, useLocale } from '../../i18n/format'
import { call } from '../../server/api'
import { askAgain, useServer } from '../../server/queries'
import { firstModels } from '../../services/ollama/catalogue'
import { ProsAndCons } from '../../services/ollama/ModelChoices'
import { isName } from '../../services/ollama/ModelDialogs'
import { placeOf, useCardName, useCardWords } from '../../services/proxmox/Cards'
import { act, useRead } from '../../services/service'
import {
  Button,
  buttonClass,
  cx,
  Disclosure,
  Icon,
  linkClass,
  Notice,
  NumberField,
  RadioGroup,
  TextField,
} from '../../ui'
import { NotFoundPage } from '../errors/ErrorPages'
import { Choices } from '../setup/Choices'
import { GuideFrame } from '../setup/GuideFrame'
import frame from '../setup/setup.module.css'
import { byUse, proposed } from './cardOrder'
import { ollamaGuide } from './guideState'
import styles from './hosts.module.css'
import { Making } from './Making'
import { PairingLine } from './PairingLine'
import { free, useHostApps, usePlace, WithHost, type HostWays } from './place'

const { use: useGuide, change, clear } = ollamaGuide

const steps = ['where', 'machine', 'model'] as const
type Step = (typeof steps)[number]
type Go = (step: Step) => void
const gibibyte = 2 ** 30
/** No card can be called that. */
const none = ' '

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
              {t(`ollamaGuide.names.${one}`)}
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
const Back = ({ to }: { to: Step }) => {
  const { t } = useTranslation()
  return (
    <Link to="/guide/ollama/$step" params={{ step: to }} className={buttonClass({ icon: true })}>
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
      title={t('ollamaGuide.where.title')}
      why={t('ollamaGuide.where.why')}
      back={<Leave />}
      onNext={async () => {
        if (chosen === 'new' || pairing) {
          change({ way: chosen })
          go('machine')
          return
        }
        await attempt(t('hostGuide.noLine'), async () => {
          const made = await call<Pairing>('POST', '/hosts/pairings', { module: 'ollama' })
          change({ way: chosen, pairing: made.id })
          go('machine')
        })
      }}
    >
      <Choices<'new' | 'line'>
        label={t('ollamaGuide.where.title')}
        value={chosen}
        onChange={setChosen}
        options={[
          {
            value: 'new',
            title: host
              ? t('ollamaGuide.where.new', { name: host.name })
              : t('ollamaGuide.where.newPlain'),
            text: t(host ? 'ollamaGuide.where.newText' : 'vpnGuide.where.newNone'),
            disabled: !host,
          },
          {
            value: 'line',
            title: t('vpnGuide.where.line'),
            text: t('ollamaGuide.where.lineText'),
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
    go('model')
  })
  return (
    <GuideFrame
      step="line"
      head={<StepNames step="machine" />}
      title={t('vpnGuide.line.title')}
      why={t('ollamaGuide.line.why')}
      back={<Back to="where" />}
    >
      <PairingLine
        id={pairing}
        wanted={{ module: 'ollama' }}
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
  const locale = useLocale()
  const { attempt } = useProblems()
  const words = useCardWords()
  const nameOf = useCardName()
  const place = usePlace(from, 'ollama')
  const cards = useRead<{ cards: HostCard[] }>(host, 'cards')
  const [typed, setTyped] = useState<{ cores?: number | null; memory?: number | null }>({})
  const [disk, setDisk] = useState<number | null>(64)
  const [clicked, setCard] = useState<string>()
  if (!place.isPossible) {
    return (
      <GuideFrame
        step="new"
        head={<StepNames step="machine" />}
        title={t('ollamaGuide.new.title')}
        back={<Back to="where" />}
      >
        <Notice title={t('place.cannot')} text={t('place.cannotText')} />
      </GuideFrame>
    )
  }
  const { node, where, name, address, more } = place
  const all = (cards.data?.cards ?? []).filter((one) => one.node === node.name)
  const able = byUse(
    all.filter(
      (one) =>
        one.ready && one.mapping !== null && one.beside.length === 0 && one.machines.length === 0,
    ),
  )
  const chosen = able.find(({ mapping }) => mapping === clicked)
  const card = clicked === none ? undefined : (chosen ?? proposed(able))
  const room = Math.floor(free(node) / gibibyte)
  // The host keeps some for itself, and the smallest models need four.
  const {
    memory = Math.max(4, Math.min(16, Math.floor(room / 2))),
    cores = Math.min(4, node.cores),
  } = typed
  const tooMuch = memory !== null && memory * gibibyte > free(node)
  return (
    <GuideFrame
      step="new"
      head={<StepNames step="machine" />}
      title={t('ollamaGuide.new.title')}
      why={t('ollamaGuide.new.why')}
      back={<Back to="where" />}
      next={t('place.make')}
      disabled={!where || !memory || !cores || !disk || cards.isPending}
      onNext={async () => {
        if (!where || !memory || !cores || !disk) return
        const wish: NewPlace = {
          ...{ host: host.id, module: 'ollama', ...where },
          size: { cores, memory: memory * 1024, disk },
          card: card?.mapping ?? null,
        }
        await attempt(t('place.failed'), async () => {
          const { task } = await call<{ task: string }>('POST', '/hosts/places', wish)
          change({ task, address: where.address.split('/')[0] })
        })
      }}
    >
      {able.length > 0 && (
        <RadioGroup
          label={t('ollamaGuide.new.card')}
          value={card?.mapping ?? none}
          onChange={setCard}
          options={[
            ...able.map((one) => ({
              ...{ value: one.mapping ?? '', label: nameOf(one) },
              hint: `${t('machines.cards.slot', { slot: placeOf(one) })}. ${t('ollamaGuide.new.cardText')}`,
            })),
            {
              ...{ value: none, label: t('ollamaGuide.new.noCard') },
              hint: t('ollamaGuide.new.noCardText'),
            },
          ]}
        />
      )}
      {all.length > 0 && able.length === 0 && (
        <Notice
          title={t('ollamaGuide.new.cardNotFree')}
          text={all.map((one) => `${nameOf(one)}. ${words(one)}`).join(' ')}
        />
      )}
      <NumberField
        label={t('ollamaGuide.new.memory')}
        help={t('ollamaGuide.new.memoryHelp', {
          size: sizeIn(locale, free(node)),
          name: node.name,
        })}
        error={tooMuch ? t('ollamaGuide.new.tooMuch') : undefined}
        unit="GiB"
        min={2}
        max={4096}
        value={memory}
        onChange={(next) => {
          setTyped({ ...typed, memory: next })
        }}
      />
      {name}
      {address}
      <Disclosure label={t('vpn.more')}>
        <div className={styles.fields}>
          <NumberField
            label={t('ollamaGuide.new.cores')}
            min={1}
            max={node.cores}
            value={cores}
            onChange={(next) => {
              setTyped({ ...typed, cores: next })
            }}
          />
          <NumberField
            label={t('ollamaGuide.new.disk')}
            help={t('ollamaGuide.new.diskHelp')}
            unit="GiB"
            min={16}
            max={65_536}
            value={disk}
            onChange={setDisk}
          />
          {more}
        </div>
      </Disclosure>
    </GuideFrame>
  )
}

function NewStep({ host, go }: { host: App; go: Go }) {
  const { t } = useTranslation()
  const { task, address } = useGuide()
  const [made] = useState(() => (app: string) => {
    change({ app, task: undefined })
    go('model')
  })
  const [undone] = useState(() => () => {
    change({ task: undefined })
  })
  if (task !== undefined && address !== undefined) {
    return (
      <Making
        {...{ task, address }}
        connector="ollama"
        head={<StepNames step="machine" />}
        title={t('ollamaGuide.making')}
        back={<Leave />}
        onMade={made}
        onUndone={undone}
      />
    )
  }
  return <WithHost host={host}>{(from) => <PlaceForm host={host} from={from} />}</WithHost>
}

const Later = ({ app }: { app: App }) => {
  const { t } = useTranslation()
  return (
    <Link to="/a/$app" params={{ app: app.id }} className={buttonClass({})} onClick={clear}>
      {t('vpnGuide.device.later')}
    </Link>
  )
}

function ModelStep({ app }: { app: App }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { attempt } = useProblems()
  const server = useRead<OllamaServer>(app, 'server')
  const [clicked, setClicked] = useState<string>()
  const [typed, setTyped] = useState('')
  return (
    <Loaded from={server}>
      {({ ours: machine }) => {
        const hasCard = (machine?.cards.length ?? 0) > 0
        // How much a card has, nobody says before it has loaded something.
        const room = machine && !hasCard ? machine.memory : undefined
        const own = firstModels(app, hasCard)
        const first = own.find(({ isBest }) => isBest) ?? own[0]
        const other = typed.trim()
        const wanted = other || (clicked ?? first?.name ?? '')
        const bad = other !== '' && !isName(other)
        const chosen = own.find(({ name }) => name === wanted)
        return (
          <GuideFrame
            step="model"
            head={<StepNames step="model" />}
            title={t('ollamaGuide.model.title')}
            why={t('ollamaGuide.model.why')}
            aside={<Later app={app} />}
            next={t('models.downloadDo')}
            disabled={!wanted || bad}
            onNext={async () => {
              await attempt(t('ollamaGuide.model.failed'), async () => {
                const fetching = await act(app, 'model.download', { name: wanted })
                change({ model: wanted, fetching })
              })
            }}
          >
            {own.length > 0 && (
              <RadioGroup
                label={t('ollamaGuide.model.which')}
                value={other ? none : wanted}
                onChange={(next) => {
                  setClicked(next)
                  setTyped('')
                }}
                options={own.map(({ id, name, size }) => ({
                  ...{ value: name, label: name },
                  hint: [
                    t(`models.known.all.${id}.for`),
                    sizeIn(locale, size),
                    room !== undefined && size > room && t('ollamaGuide.model.tooLarge'),
                  ]
                    .filter(Boolean)
                    .join('. '),
                }))}
              />
            )}
            {chosen && <ProsAndCons id={chosen.id} />}
            <TextField
              label={t('ollamaGuide.model.other')}
              help={
                <a
                  className={linkClass}
                  href="https://ollama.com/library"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t('models.library')}
                </a>
              }
              error={bad ? t('models.badName') : undefined}
              code
              autoComplete="off"
              spellCheck={false}
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value)
              }}
            />
          </GuideFrame>
        )
      }}
    </Loaded>
  )
}

/** The model comes, and then it can help here at once, if it is one that can. */
function FetchStep({ app, model, fetching }: { app: App; model: string; fetching: string }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const navigate = useNavigate()
  const from = useServer<TaskDetails>(`/tasks/${fetching}`, { every: 1 })
  const state = from.data?.state
  const isDone = state === 'done'
  const models = useRead<{ models: LanguageModel[] }>(app, 'models', {}, { every: isDone ? 2 : 10 })
  const helper = useServer<HelperView>('/helper')
  const full = model.includes(':') ? model : `${model}:latest`
  const known = models.data?.models.find(({ name }) => name === full)
  const helps = isDone && known?.abilities.includes('tools') === true
  const open = async () => {
    clear()
    await navigate({ to: '/a/$app', params: { app: app.id } })
  }
  return (
    <GuideFrame
      step="fetching"
      head={<StepNames step="model" />}
      title={t(isDone ? 'ollamaGuide.done.title' : 'ollamaGuide.fetching.title', {
        name: app.name,
        model,
      })}
      why={t(isDone ? (helps ? 'ollamaGuide.done.why' : 'ollamaGuide.done.plain') : 'place.takes')}
      {...(helps
        ? {
            aside: <Button onClick={() => void open()}>{t('ollamaGuide.done.only')}</Button>,
            next: t('ollamaGuide.done.help'),
            disabled: !helper.data,
            onNext: async () => {
              const worked = await attempt(t('helper.notSaved'), async () => {
                await call('PATCH', '/helper', {
                  ...helper.data?.settings,
                  ...{ app: app.id, model: full },
                })
                await askAgain('/helper')
              })
              if (worked) await open()
            },
          }
        : isDone
          ? { next: t('apps.open', { name: app.name }), onNext: open }
          : {
              aside: <Later app={app} />,
              ...((state === 'failed' || state === 'undone') && {
                next: t('ollamaGuide.model.again'),
                onNext: () => {
                  change({ fetching: undefined })
                },
              }),
            })}
    >
      {!isDone && <Loaded from={from}>{(found) => <TaskSteps task={found} />}</Loaded>}
    </GuideFrame>
  )
}

/** From nothing to a model that answers, one question per page (docs/services/ollama.md). */
export function OllamaGuide() {
  const { step } = useParams({ from: '/guide/ollama/$step' })
  const navigate = useNavigate()
  const [host] = useHostApps()
  const { app: own, way, pairing, model, fetching } = useGuide()
  const app = useApps().appOf(own ?? '')
  const [go] = useState(() => (next: Step) => {
    void navigate({ to: '/guide/ollama/$step', params: { step: next } })
  })
  const known = steps.find((one) => one === step)
  if (!known) return <NotFoundPage />
  // Whoever opens a later page without what comes before begins at the beginning.
  if (known === 'machine' && way === 'line' && pairing)
    return <LineStep pairing={pairing} go={go} />
  if (known === 'machine' && way === 'new' && host) return <NewStep host={host} go={go} />
  if (known === 'model' && app && model && fetching) {
    return <FetchStep app={app} model={model} fetching={fetching} />
  }
  if (known === 'model' && app) return <ModelStep app={app} />
  return <WhereStep go={go} />
}
