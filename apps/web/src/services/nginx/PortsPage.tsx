import type { App, PortForm, WebServer, WebWish } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { Stage } from '../../app/shell'
import {
  Button,
  buttonClass,
  EmptyState,
  Notice,
  NumberField,
  RadioGroup,
  Select,
  Sheet,
  Status,
  Table,
  TextArea,
  TextField,
  type Tone,
} from '../../ui'
import styles from './nginx.module.css'
import {
  isDoor,
  newPort,
  portDraftOf,
  portFormOf,
  portMistakes,
  presets,
  type PortDraft,
  type Preset,
} from './portDraft'
import { Review } from './Review'
import { State } from './State'
import { mayChange, pathTo, useReplies, useWeb } from './web'

/** One line of the table: ours with its form, or one that somebody has written into a file. */
interface Line {
  id: string
  name: string
  outside: string
  leadsTo: string
  isOn: boolean
  targets: readonly string[]
  form?: PortForm
  file?: string
}

/** Nobody writes port 3,389. */
const plain = { useGrouping: false }

/** No two have the same port in the same protocol, and the list comes anew every few seconds. */
const isIt = (one: PortForm, form: PortForm | undefined) =>
  one.port === form?.port && one.protocol === form.protocol

const at = (host: string, port: number) =>
  `${host.includes(':') ? `[${host}]` : host}:${String(port)}`

function linesOf({ ports }: WebServer, words: Record<PortForm['protocol'], string>): Line[] {
  return [
    ...ports.ours.map((form): Line => {
      const target = at(form.target.host, form.target.port)
      return {
        ...{ id: `${form.protocol}:${String(form.port)}`, name: form.name, form },
        ...{ outside: `${String(form.port)} ${words[form.protocol]}`, leadsTo: target },
        ...{ isOn: form.isOn, targets: form.protocol === 'udp' ? [] : [`tcp://${target}`] },
      }
    }),
    ...ports.others.map(({ listen, targets, file, line }): Line => ({
      ...{ id: `${file}:${String(line)}`, name: file.slice(file.lastIndexOf('/') + 1), file },
      ...{ outside: listen.join(', '), isOn: true, targets },
      leadsTo: targets.map((one) => one.replace(/^\w+:\/\//, '')).join(', '),
    })),
  ]
}

function PortFields({
  draft,
  isNew,
  mistakes,
  onChange,
}: {
  draft: PortDraft
  isNew: boolean
  mistakes: ReturnType<typeof portMistakes>
  onChange: (change: Partial<PortDraft>) => void
}) {
  const { t } = useTranslation()
  const [preset, setPreset] = useState<Preset | 'other'>('other')
  return (
    <div className={styles.fields}>
      {isNew && (
        <Select<Preset | 'other'>
          label={t('web.ports.what')}
          value={preset}
          onChange={(next) => {
            setPreset(next)
            if (next !== 'other') onChange(presets[next])
          }}
          options={[
            { value: 'other', label: t('web.ports.other') },
            ...(Object.keys(presets) as Preset[]).map((value) => ({
              value,
              label: presets[value].name,
            })),
          ]}
        />
      )}
      <TextField
        label={t('web.ports.name')}
        autoComplete="off"
        maxLength={60}
        value={draft.name}
        onChange={(event) => {
          onChange({ name: event.target.value })
        }}
      />
      <TextField
        label={t('web.ports.host')}
        help={t('web.ports.hostHelp')}
        error={mistakes.host === undefined ? undefined : t('web.ports.badHost')}
        code
        autoComplete="off"
        spellCheck={false}
        value={draft.host}
        onChange={(event) => {
          onChange({ host: event.target.value })
        }}
      />
      <NumberField
        label={t('web.ports.targetPort')}
        format={plain}
        min={1}
        max={65_535}
        value={draft.targetPort}
        onChange={(targetPort) => {
          // Mostly it is the same one outside.
          const follows = draft.port === null || draft.port === draft.targetPort
          onChange({ targetPort, ...(isNew && follows && { port: targetPort }) })
        }}
      />
      <NumberField
        label={t('web.ports.port')}
        help={t('web.ports.portHelp')}
        error={mistakes.port && t(`web.ports.${mistakes.port}`)}
        format={plain}
        min={1}
        max={65_535}
        value={draft.port}
        onChange={(port) => {
          onChange({ port })
        }}
      />
      <RadioGroup<PortDraft['protocol']>
        label={t('web.ports.protocol')}
        value={draft.protocol}
        onChange={(protocol) => {
          onChange({ protocol })
        }}
        options={[
          { value: 'tcp', label: t('web.ports.tcp'), hint: t('web.ports.tcpText') },
          { value: 'udp', label: t('web.ports.udp'), hint: t('web.ports.udpText') },
          { value: 'both', label: t('web.ports.both') },
        ]}
      />
      <RadioGroup<PortDraft['access']>
        label={t('web.ports.access')}
        value={draft.access}
        onChange={(access) => {
          onChange({ access })
        }}
        options={[
          { value: 'everyone', label: t('web.everyone'), hint: t('web.everyoneText') },
          { value: 'chosen', label: t('web.chosen'), hint: t('web.chosenText') },
        ]}
      />
      {draft.access === 'chosen' && (
        <TextArea
          label={t('web.allowed')}
          help={t('web.allowedHelp')}
          error={
            mistakes.allowed === undefined
              ? undefined
              : t('web.badPlace', { place: mistakes.allowed })
          }
          code
          rows={3}
          value={draft.allowed}
          onChange={(event) => {
            onChange({ allowed: event.target.value })
          }}
        />
      )}
      {isDoor(draft) && <Notice title={t('web.ports.door')} text={t('web.ports.doorText')} />}
    </div>
  )
}

function PortSheet({
  server,
  form,
  onWish,
  onClose,
}: {
  server: WebServer
  /** The one that is changed. Without: a new one. */
  form: PortForm | undefined
  onWish: (wish: WebWish) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { networks, sites, ports } = server
  const [draft, setDraft] = useState(() => (form ? portDraftOf(form, networks) : newPort(networks)))
  const about = { sites, others: ports.ours.filter((one) => !isIt(one, form)) }
  const next = portFormOf(draft, about)
  return (
    <Sheet
      open
      onClose={onClose}
      title={form ? t('web.ports.change', { name: form.name }) : t('web.ports.new')}
      description={t('web.ports.sheetText')}
      actions={
        <Button
          size="footer"
          look="primary"
          disabled={!next || JSON.stringify(next) === JSON.stringify(form)}
          onClick={() => {
            if (!next) return
            onWish({
              ports: form
                ? ports.ours.map((one) => (isIt(one, form) ? next : one))
                : [...ports.ours, next],
            })
          }}
        >
          {t('web.look')}
        </Button>
      }
    >
      <PortFields
        draft={draft}
        isNew={!form}
        mistakes={portMistakes(draft, about)}
        onChange={(change) => {
          setDraft({ ...draft, ...change })
        }}
      />
    </Sheet>
  )
}

function Ports({
  app,
  server,
  canChange,
  onOpen,
  onWish,
}: {
  app: App
  server: WebServer
  canChange: boolean
  onOpen: (form: PortForm) => void
  onWish: (wish: WebWish) => void
}) {
  const { t } = useTranslation()
  const replies = useReplies(app).data
  const { ours } = server.ports
  const state = ({ isOn, targets }: Line): { tone: Tone; word: string } => {
    if (!isOn) return { tone: 'idle', word: t('web.off') }
    const behind = replies?.targets.filter(({ target }) => targets.includes(target)) ?? []
    if (behind.some(({ works }) => !works)) return { tone: 'bad', word: t('web.silent') }
    if (behind.length > 0) return { tone: 'ok', word: t('web.answers') }
    return { tone: 'idle', word: t('web.on') }
  }
  const words = {
    ...{ tcp: t('web.ports.tcp'), udp: t('web.ports.udp'), both: t('web.ports.both') },
  }
  return (
    <Table<Line>
      label={t('web.ports.title')}
      entries={linesOf(server, words)}
      idOf={({ id }) => id}
      nameOf={({ name }) => name}
      sortedBy={{ id: 'name', desc: false }}
      link={({ file }) =>
        file && mayChange(app) ? (
          <Link to="/a/$app/$" params={{ app: app.id, _splat: `files/${pathTo(file)}` }} />
        ) : undefined
      }
      menu={({ form }) =>
        !form || !canChange
          ? []
          : [
              {
                entries: [
                  {
                    ...{ label: t('web.ports.edit'), icon: 'pencil', leads: true },
                    onSelect: () => {
                      onOpen(form)
                    },
                  },
                  {
                    label: t(form.isOn ? 'web.turnOff' : 'web.turnOn'),
                    ...{ icon: 'power', leads: true },
                    onSelect: () => {
                      onWish({
                        ports: ours.map((one) =>
                          isIt(one, form) ? { ...form, isOn: !form.isOn } : one,
                        ),
                      })
                    },
                  },
                ],
              },
              {
                entries: [
                  {
                    ...{ label: t('web.ports.delete'), icon: 'trash' },
                    ...{ destructive: true, leads: true },
                    onSelect: () => {
                      onWish({ ports: ours.filter((one) => !isIt(one, form)) })
                    },
                  },
                ],
              },
            ]
      }
      columns={[
        ...(
          [
            ['name', t('web.ports.name')],
            ['outside', t('web.ports.port')],
            ['leadsTo', t('web.leadsTo')],
          ] as const
        ).map(([id, header]) => ({
          ...{ id, header },
          cell: (line: Line) => line[id],
          sortBy: (line: Line) => line[id],
        })),
        {
          ...{ id: 'state', header: t('web.ports.state') },
          cell: (line) => <Status {...state(line)} />,
          sortBy: (line) => state(line).word,
        },
        {
          ...{ id: 'kind', header: t('web.madeBy') },
          cell: ({ form }) => t(form ? 'web.kinds.ours' : 'web.kinds.foreign'),
          sortBy: ({ form }) => (form ? 0 : 1),
        },
      ]}
    />
  )
}

/** Everything that is no website, and still has to get to a machine at home: a remote desktop, a game. */
export function PortsPage({ app }: { app: App }) {
  const { t } = useTranslation()
  const web = useWeb(app)
  const [open, setOpen] = useState<{ form?: PortForm }>()
  const [wish, setWish] = useState<WebWish>()
  const may = mayChange(app)
  const ports = web.data?.ports
  const canChange = may && web.data?.waiting === null && ports?.missing === null && !ports.isChanged
  const isEmpty = ports?.ours.length === 0 && ports.others.length === 0
  const add = (
    <Button
      look="primary"
      icon="plus"
      disabled={!canChange}
      onClick={() => {
        setOpen({})
      }}
    >
      {t('web.ports.new')}
    </Button>
  )
  return (
    <Stage
      title={t('web.ports.title')}
      description={t('web.ports.text')}
      actions={may && ports?.missing === null && add}
    >
      <Loaded from={web}>
        {(server) => (
          <>
            <State app={app} server={server} />
            {server.ports.isChanged && (
              <Notice
                title={t('web.ports.byHand')}
                text={t('web.byHandText')}
                actions={
                  may && (
                    <>
                      <Link
                        className={buttonClass({ size: 'small', look: 'primary' })}
                        to="/a/$app/$"
                        params={{ app: app.id, _splat: `files/${pathTo(server.ports.file)}` }}
                      >
                        {t('web.editFile')}
                      </Link>
                      <Button
                        size="small"
                        disabled={server.waiting !== null}
                        onClick={() => {
                          setWish({ ports: server.ports.ours })
                        }}
                      >
                        {t('web.restore')}
                      </Button>
                    </>
                  )
                }
              />
            )}
            {server.ports.missing ? (
              <EmptyState
                title={t('web.ports.missing')}
                text={t(`web.ports.missingText.${server.ports.missing}`)}
              />
            ) : isEmpty ? (
              <EmptyState title={t('web.ports.none')} text={t('web.ports.noneText')} />
            ) : (
              <>
                <Ports
                  {...{ app, server, canChange }}
                  onOpen={(form) => {
                    setOpen({ form })
                  }}
                  onWish={setWish}
                />
                <p className={styles.explain}>
                  {t('web.ports.router', { address: new URL(app.address).hostname })}{' '}
                  {server.container && t('web.ports.container', { name: server.container })}
                </p>
              </>
            )}
          </>
        )}
      </Loaded>
      {open && web.data && (
        <PortSheet
          server={web.data}
          form={open.form}
          onWish={setWish}
          onClose={() => {
            setOpen(undefined)
          }}
        />
      )}
      {wish && (
        <Review
          app={app}
          wish={wish}
          onClose={() => {
            setWish(undefined)
          }}
          onDone={() => {
            setOpen(undefined)
          }}
        />
      )}
    </Stage>
  )
}
