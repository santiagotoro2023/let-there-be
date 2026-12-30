import type { App, OllamaMachine, OllamaServer } from '@let-there-be/shared'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { sizeIn, useLocale } from '../../i18n/format'
import {
  Button,
  buttonClass,
  Card,
  ConfirmDialog,
  LogView,
  Notice,
  Row,
  SearchField,
  Section,
  Select,
  TextField,
  toast,
} from '../../ui'
import { actConfirmed, finished, useRead } from '../service'
import styles from './ollama.module.css'
import { serverSettings, type ServerGroup } from './serverSettings'

const guide = 'https://docs.ollama.com/faq#how-do-i-configure-ollama-server'
const groups = Object.keys(serverSettings) as ServerGroup[]
type Variable = (typeof serverSettings)[ServerGroup][number]

/** All settings of the server. Only our agent on its machine can change them, and without it that is said. */
export function ServerTab({ app }: { app: App }) {
  const from = useRead<OllamaServer>(app, 'server')
  return (
    <Loaded from={from}>
      {({ ours }) =>
        ours ? (
          // What somebody has typed belongs to the settings that they have seen.
          <Ours key={ours.digest} app={app} machine={ours} />
        ) : (
          <Foreign app={app} />
        )
      }
    </Loaded>
  )
}

function Foreign({ app: { name } }: { app: App }) {
  const { t } = useTranslation()
  const standardOf = useStandard()
  return (
    <>
      <Notice
        title={t('ollamaServer.fixed')}
        text={t('ollamaServer.fixedText', { name })}
        actions={
          <a
            className={buttonClass({ size: 'small' })}
            href={guide}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('ollamaServer.guide')}
          </a>
        }
      />
      <Settings show={(one) => ({ value: standardOf(one) })} />
    </>
  )
}

function Ours({ app, machine }: { app: App; machine: OllamaMachine }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { say } = useProblems()
  const standardOf = useStandard()
  const { settings: now, digest, cards, memory, diskFree, diskSize } = machine
  /** Also those that this page does not know. They stay as they are. */
  const [wanted, setWanted] = useState<Readonly<Record<string, string>>>(now)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const names = new Set([...Object.keys(now), ...Object.keys(wanted)])
  const isChanged = [...names].some((name) => now[name] !== wanted[name])
  const set = (name: string, value: string | undefined) => {
    const others = Object.entries(wanted).filter(([one]) => one !== name)
    // An empty one means that Ollama decides itself, so it is left out.
    setWanted(Object.fromEntries(value ? [...others, [name, value]] : others))
  }

  const save = async () => {
    setAsking(false)
    setBusy(true)
    try {
      const deed = { action: 'server.change', object: 'server' }
      const task = await actConfirmed(app, deed, { digest, settings: wanted })
      if (task) await finished(task)
      toast.done(t('ollamaServer.saved'))
    } catch (error) {
      toast.failed(t('ollamaServer.notSaved'), say(error))
    }
    setBusy(false)
  }

  const control = (one: Variable): ReactNode => {
    const { name, standard } = one
    const label = t(`ollamaServer.settings.${name}.title`)
    const value = wanted[name] ?? ''
    if (standard !== 'on' && standard !== 'off') {
      return (
        <TextField
          hideLabel
          label={label}
          code
          autoComplete="off"
          spellCheck={false}
          placeholder={standardOf(one)}
          value={value}
          onChange={(event) => {
            set(name, event.target.value)
          }}
        />
      )
    }
    // The one that comes from llama.cpp has words of its own.
    const [on, off] = name.startsWith('LLAMA_ARG') ? ['on', 'off'] : ['1', '0']
    const isOn = ['1', 't', 'true', 'on', 'yes'].includes(value.toLowerCase())
    return (
      <Select
        hideLabel
        label={label}
        value={value === '' ? 'itself' : isOn ? on : off}
        onChange={(next) => {
          set(name, next === 'itself' ? undefined : next)
        }}
        options={[
          { value: 'itself', label: t('ollamaServer.itself', { value: standardOf(one) }) },
          { value: on, label: t('ollamaServer.standards.on') },
          { value: off, label: t('ollamaServer.standards.off') },
        ]}
      />
    )
  }

  return (
    <>
      <p className={styles.machine}>
        {t('ollamaServer.ours', {
          machine: machine.machine,
          memory: sizeIn(locale, memory),
          free: sizeIn(locale, diskFree),
          size: sizeIn(locale, diskSize),
        })}
      </p>
      {cards.some(({ driver }) => driver === '') && (
        <Notice title={t('ollamaServer.noDriver')} text={t('ollamaServer.noDriverText')} />
      )}
      <Settings show={(one) => ({ end: <div className={styles.setting}>{control(one)}</div> })} />
      <div className={styles.save}>
        <Button
          look="primary"
          busy={busy}
          disabled={!isChanged}
          onClick={() => {
            setAsking(true)
          }}
        >
          {t(busy ? 'ollamaServer.saving' : 'ollamaServer.save')}
        </Button>
        <Button
          disabled={!isChanged || busy}
          onClick={() => {
            setWanted(now)
          }}
        >
          {t('ollamaServer.discard')}
        </Button>
      </div>
      <Log app={app} />
      {asking && (
        <ConfirmDialog
          open
          onClose={() => {
            setAsking(false)
          }}
          title={t('ollamaServer.ask')}
          description={t('ollamaServer.askText')}
          confirm={t('ollamaServer.save')}
          onConfirm={() => void save()}
        />
      )}
    </>
  )
}

function Log({ app }: { app: App }) {
  const { t } = useTranslation()
  const from = useRead<{ lines: string[] }>(app, 'log', {}, { every: 10 })
  return (
    <Section title={t('ollamaServer.log')} description={t('ollamaServer.logText')}>
      <Loaded from={from}>
        {({ lines }) =>
          lines.length === 0 ? (
            <p className={styles.nothing}>{t('ollamaServer.logEmpty')}</p>
          ) : (
            <LogView
              label={t('ollamaServer.log')}
              lines={lines.map((text, id) => ({ id, text }))}
            />
          )
        }
      </Loaded>
    </Section>
  )
}

function useStandard() {
  const { t } = useTranslation()
  return ({ standard }: Variable): string =>
    typeof standard === 'object' ? standard.is : t(`ollamaServer.standards.${standard}`)
}

/** All of them, in groups, with a search. */
function Settings({
  show,
}: {
  show: (one: Variable) => { value: ReactNode } | { end: ReactNode }
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const wanted = search.trim().toLowerCase()
  const found = groups.flatMap((group) => {
    const rows = serverSettings[group]
      .map((one) => ({
        one,
        title: t(`ollamaServer.settings.${one.name}.title`),
        text: t(`ollamaServer.settings.${one.name}.text`),
      }))
      .filter(({ one, title, text }) =>
        `${one.name} ${title} ${text}`.toLowerCase().includes(wanted),
      )
    return rows.length > 0 ? [{ group, rows }] : []
  })
  return (
    <>
      <SearchField label={t('ollamaServer.search')} value={search} onSearch={setSearch} />
      {found.length === 0 && <p className={styles.nothing}>{t('ui.noMatch')}</p>}
      {found.map(({ group, rows }) => (
        <Section key={group} title={t(`ollamaServer.groups.${group}`)}>
          <Card>
            {rows.map(({ one, title, text }) => (
              <Row
                key={one.name}
                title={title}
                description={
                  <>
                    {text}
                    <code className={styles.variable}>{one.name}</code>
                  </>
                }
                {...show(one)}
              />
            ))}
          </Card>
        </Section>
      ))}
    </>
  )
}
