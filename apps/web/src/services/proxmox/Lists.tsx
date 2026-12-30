import type { App, HostEntry, HostField, HostList } from '@let-there-be/shared'
import { useNavigate } from '@tanstack/react-router'
import { useState, type ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { Button, Card, ConfirmDialog, Notice, Row, Table, toast, type MenuGroups } from '../../ui'
import { act, actConfirmed, useRead } from '../service'
import { DiskSheet } from './DiskSheet'
import { EntrySheet } from './EntrySheet'
import { useEntryWords } from './entryWords'
import { switchValue } from './fields'
import { asSwitch, columnsOf, isRules, sortSettings, standardOf, within } from './lists'
import { useMachineActions } from './machines'
import styles from './proxmox.module.css'
import { deedOf, entryOf, mayIn, readsOf, type Which } from './which'

/** Where an entry opens: on a page of its own, or in the place where the list already is. */
export interface Ways {
  go: (path: readonly string[]) => void
  link: (path: readonly string[]) => ReactElement<{ className?: string }>
}

/** Our key may only look at this. */
export function MoreRights({ right }: { right: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  if (right === 'root') {
    // The only one of these so far is an account at an authority.
    const command = 'pvenode acme account register default marco@example.com'
    return <Notice title={t('entries.root')} text={t('entries.rootText', { command })} />
  }
  return (
    <Notice
      title={t('entries.onlyLook')}
      text={t('entries.onlyLookText', { right })}
      actions={
        <Button
          size="small"
          onClick={() => void navigate({ to: '/guide/proxmox/$step', params: { step: 'rights' } })}
        >
          {t('hosts.moreRights')}
        </Button>
      }
    />
  )
}

/** Something that is there once: each of its settings is a row. */
export function Settings({
  app,
  which,
  list,
  mayChange,
}: {
  app: App
  which: Which
  list: HostList
  mayChange: boolean
}) {
  const { t } = useTranslation()
  const { titleOf, fieldTitle, say, wordOf } = useEntryWords()
  const [open, setOpen] = useState<HostField>()
  const [entry] = list.entries
  const values = entry?.values ?? {}
  const fields = (list.change ?? []).map(asSwitch).flatMap((field) =>
    field.many
      ? [0, 1, 2, 3, 4].map((at) => ({
          ...field,
          name: `${field.name}${String(at)}`,
          many: false,
        }))
      : [field],
  )
  const facts = Object.entries(values).filter(
    ([name, value]) =>
      !['digest', 'localtime', 'allowed-tags'].includes(name) &&
      value !== '' &&
      !fields.some((one) => one.name === name),
  )
  const now = (field: HostField) => {
    const value = values[field.name]
    if (value === undefined || value === '') {
      const standard = standardOf(which.kind, field)
      if (standard === undefined) return t('entries.notSet')
      const isSwitch = field.type === 'switch'
      const words = isSwitch
        ? t(switchValue(standard) ? 'machines.on' : 'machines.off')
        : wordOf(field.name, standard)
      return t('machines.standard', { value: words })
    }
    if (field.type === 'switch') return t(switchValue(value) ? 'machines.on' : 'machines.off')
    return wordOf(field.name, value)
  }
  const isSet = ({ name }: HostField) => Boolean(values[name])
  return (
    <>
      {facts.length > 0 && (
        <Card>
          {facts.map(([name, value]) => (
            <Row key={name} title={titleOf(name)} value={say(which.kind, name, value)} />
          ))}
        </Card>
      )}
      <Card>
        {sortSettings(which.kind, fields, values).map((field) => (
          <Row
            key={field.name}
            title={fieldTitle(field)}
            description={
              <>
                {field.text && <span>{field.text.split('\n')[0]}</span>}
                <span className={isSet(field) ? styles.value : styles.line}>{now(field)}</span>
              </>
            }
            {...(mayChange && {
              onClick: () => {
                setOpen(field)
              },
            })}
          />
        ))}
      </Card>
      {open && entry && (
        <EntrySheet
          key={open.name}
          app={app}
          which={which}
          list={list}
          entry={{ ...entry, digest: values.digest ?? null }}
          only={open}
          onClose={() => {
            setOpen(undefined)
          }}
        />
      )}
    </>
  )
}

const deeds = ['start', 'restart', 'reload', 'stop'] as const
/** A service of the host itself. Some of them carry the host's own pages, and us with them. */
function ServiceQuestion({
  app,
  node,
  asked: { service, what },
  onClose,
}: {
  app: App
  node: string
  asked: { service: string; what: (typeof deeds)[number] }
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { follow } = useMachineActions(app)
  const isVital = ['pveproxy', 'pvedaemon', 'pve-cluster', 'sshd', 'ssh'].includes(service)
  return (
    <ConfirmDialog
      open
      destructive={what === 'stop'}
      onClose={onClose}
      title={t(`entries.services.ask.${what}`, { name: service })}
      description={t(isVital ? 'entries.services.vital' : 'entries.services.text')}
      confirm={t(`entries.services.${what}`)}
      {...(isVital && { typed: { text: service, label: t('users.typeName', { name: service }) } })}
      onConfirm={() => {
        onClose()
        const deed = { action: 'service.run', object: service, typed: service }
        void follow(
          t('entries.failed.change', { name: service }),
          t(`entries.services.done.${what}`, { name: service }),
          () => actConfirmed(app, deed, { node, service, what }),
        )
      }}
    />
  )
}

/** A whole entry to be changed: lists leave out some of what is set in it. */
function Change({
  app,
  which,
  list,
  id,
  onClose,
}: {
  app: App
  which: Which
  list: HostList
  id: string
  onClose: () => void
}) {
  const { data, error } = useRead<HostEntry & { digest: string | null }>(
    ...([app, readsOf(which).entry, entryOf(which, id)] as const),
  )
  // The one from the list is better than nothing while the host does not answer.
  const entry = data ?? (error ? list.entries.find((one) => one.id === id) : undefined)
  if (!entry) return null
  return (
    <EntrySheet
      app={app}
      which={which}
      list={list}
      entry={{ digest: null, ...entry }}
      onClose={onClose}
    />
  )
}

const deedIcons = {
  backup: 'archive',
  replicate: 'copy',
  sync: 'reload',
  test: 'send',
  unlock: 'lock',
} as const
/** These two change who gets in, so they are asked about first. */
const loud = ['sync', 'unlock'] as const
const loudOf = (entry: HostEntry) => loud.find((deed) => deed === entry.deed)

export function Entries({
  app,
  which,
  list,
  opened,
  ways: { go, link },
}: {
  app: App
  which: Which
  list: HostList
  /** From the address. */
  opened: string | undefined
  ways: Ways
}) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { can, follow } = useMachineActions(app)
  const { titleOf, say } = useEntryWords()
  const [running, setRunning] = useState<{ entry: HostEntry; deed: (typeof loud)[number] }>()
  const [asked, setAsked] = useState<HostEntry>()
  const [service, setService] = useState<{ service: string; what: (typeof deeds)[number] }>()
  const { kind, in: parent } = which
  const inner = within[kind]
  const columns = columnsOf(kind, list.entries)
  const mayChange = can(mayIn(which, 'change')) && list.change !== null && list.lacks === null
  const mayPartition = can('disk.partition') && list.lacks === null
  const mayRun = can('entry.run') && list.lacks === null
  const mayDelete = can(mayIn(which, 'delete')) && list.remove && list.lacks === null
  const here = parent === undefined ? [kind] : [kind, parent]
  const move = (entry: HostEntry, to: number) =>
    attempt(t('entries.failed.change', { name: entry.id }), async () => {
      const input = { ...entryOf(which, entry.id), set: { moveto: String(to) }, unset: [] }
      await actConfirmed(app, deedOf(which, 'change', entry.id), input)
    })
  /** What the entry is there for, now instead of later. */
  const run = (entry: HostEntry) => {
    const { deed = 'test' } = entry
    const name = nameOf(entry)
    const object = [kind, entry.id].join('/')
    const input = entryOf(which, entry.id)
    return follow(
      t(`entries.deeds.failed.${deed}`, { name }),
      t(`entries.deeds.done.${deed}`, { name }),
      () =>
        loudOf(entry)
          ? actConfirmed(app, { action: 'entry.run', object }, input)
          : act(app, 'entry.run', input),
    )
  }
  const menuOf = (entry: HostEntry): MenuGroups => {
    const place = Number(entry.id)
    return [
      {
        entries: [
          ...(inner
            ? [
                {
                  ...{ label: t(`entries.kinds.${inner}.title`), icon: 'arrow-right' as const },
                  onSelect: () => {
                    go([inner, entry.id])
                  },
                },
              ]
            : []),
          ...(entry.deed && mayRun
            ? [
                {
                  ...{ label: t(`entries.deeds.do.${entry.deed}`), leads: true },
                  icon: deedIcons[entry.deed],
                  onSelect: () => {
                    const deed = loudOf(entry)
                    if (deed) setRunning({ entry, deed })
                    else void run(entry)
                  },
                },
              ]
            : []),
          ...(kind === 'services' && can('service.run') && list.lacks === null
            ? deeds
                .filter((what) => (entry.values.state === 'running') === (what !== 'start'))
                .map((what) => ({
                  ...{ label: t(`entries.services.${what}`), leads: true },
                  icon: (what === 'start' ? 'play' : what === 'stop' ? 'stop' : 'reload') as 'play',
                  onSelect: () => {
                    setService({ service: entry.id, what })
                  },
                }))
            : []),
          ...(mayChange && !entry.ours
            ? [
                {
                  ...{ label: t('entries.change'), icon: 'pencil' as const, leads: true },
                  onSelect: () => {
                    go([...here, entry.id])
                  },
                },
              ]
            : []),
          ...(mayChange && isRules(kind)
            ? [
                {
                  ...{ label: t('entries.up'), icon: 'arrow-up' as const, disabled: place === 0 },
                  onSelect: () => void move(entry, place - 1),
                },
                {
                  ...{ label: t('entries.down'), icon: 'arrow-down' as const },
                  disabled: place === list.entries.length - 1,
                  // The host puts it before the one that is there now.
                  onSelect: () => void move(entry, place + 2),
                },
              ]
            : []),
        ],
      },
      {
        entries:
          mayDelete && !entry.ours
            ? [
                {
                  ...{ label: t('entries.delete'), icon: 'trash' as const },
                  ...{ destructive: true, leads: true },
                  onSelect: () => {
                    setAsked(entry)
                  },
                },
              ]
            : [],
      },
    ].filter(({ entries }) => entries.length > 0)
  }
  const disk =
    kind === 'disks' ? list.entries.find(({ id }) => id === `/${opened ?? ''}`) : undefined
  const hasMenu = list.entries.some((entry) => menuOf(entry).length > 0)
  const nameOf = (entry: HostEntry) =>
    isRules(kind)
      ? [entry.values.type, entry.values.action, entry.values.macro ?? entry.values.dport]
          .filter(Boolean)
          .join(' ')
      : kind === 'backup-jobs'
        ? (entry.values.comment ?? '') || entry.id
        : entry.id
  return (
    <>
      <Table
        label={t(`entries.kinds.${kind}.title`)}
        entries={list.entries}
        idOf={({ id }) => id}
        nameOf={nameOf}
        {...(!isRules(kind) && { sortedBy: { id: columns[0] ?? 'id', desc: false } })}
        {...(hasMenu && { menu: menuOf })}
        link={(entry) => {
          const to =
            kind === 'disks'
              ? [kind, entry.id.replace(/^\//, '')]
              : inner
                ? [inner, entry.id]
                : mayChange && !entry.ours
                  ? [...here, entry.id]
                  : undefined
          return to && link(to)
        }}
        columns={columns.map((name) => ({
          id: name,
          header: titleOf(name),
          cell: ({ values }: HostEntry) => {
            const said = say(kind, name, values[name])
            return (
              <span className={styles.cell} title={said}>
                {said}
              </span>
            )
          },
          // The order of rules is what they mean.
          ...(!isRules(kind) && {
            sortBy: ({ values }: HostEntry) => {
              const value = values[name] ?? ''
              return value !== '' && !Number.isNaN(Number(value)) ? Number(value) : value
            },
          }),
        }))}
      />
      {opened !== undefined && mayChange && (
        <Change
          key={opened}
          app={app}
          which={which}
          list={list}
          id={opened}
          onClose={() => {
            go(here)
          }}
        />
      )}
      {disk && which.node && (
        <DiskSheet
          app={app}
          node={which.node}
          disk={disk}
          mayChange={mayPartition}
          onClose={() => {
            go(here)
          }}
        />
      )}
      {service && (
        <ServiceQuestion
          app={app}
          node={which.node ?? ''}
          asked={service}
          onClose={() => {
            setService(undefined)
          }}
        />
      )}
      {running && (
        <ConfirmDialog
          open
          onClose={() => {
            setRunning(undefined)
          }}
          title={t(`entries.deeds.ask.${running.deed}`, { name: nameOf(running.entry) })}
          description={t(`entries.deeds.text.${running.deed}`)}
          confirm={t(`entries.deeds.do.${running.deed}`)}
          onConfirm={() => {
            setRunning(undefined)
            void run(running.entry)
          }}
        />
      )}
      {asked && (
        <ConfirmDialog
          open
          destructive
          onClose={() => {
            setAsked(undefined)
          }}
          title={t('entries.askDelete', { name: nameOf(asked) })}
          description={t(
            list.serious.make
              ? 'entries.deletes.disk'
              : list.serious.remove
                ? 'entries.deletes.serious'
                : kind === 'network' || list.waiting !== null
                  ? 'entries.deletes.waits'
                  : 'entries.deletes.usual',
          )}
          {...(list.serious.remove && {
            typed: { text: asked.id, label: t('users.typeName', { name: asked.id }) },
          })}
          confirm={t('entries.delete')}
          onConfirm={() => {
            const { id } = asked
            const name = nameOf(asked)
            setAsked(undefined)
            void attempt(t('entries.failed.delete', { name }), async () => {
              const deed = { ...deedOf(which, 'delete', id), typed: id }
              await actConfirmed(app, deed, entryOf(which, id))
              toast.done(t('entries.done.delete', { name }))
            })
          }}
        />
      )}
    </>
  )
}
