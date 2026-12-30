import type { App, HostEntry, HostField, HostList, HostListKind } from '@let-there-be/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { Stage } from '../../app/shell'
import { NotFoundPage } from '../../pages/errors/ErrorPages'
import {
  Button,
  buttonClass,
  Card,
  ConfirmDialog,
  DirectoryCard,
  Disclosure,
  EmptyState,
  Icon,
  Notice,
  Row,
  SearchField,
  Section,
  Segmented,
  Table,
  toast,
  type MenuGroups,
} from '../../ui'
import { act, actConfirmed, useRead } from '../service'
import { DiskSheet } from './DiskSheet'
import { EntrySheet, objectOf, queryOf, type Which } from './EntrySheet'
import { useEntryWords } from './entryWords'
import { switchValue } from './fields'
import {
  above,
  asSwitch,
  columnsOf,
  isOfNode,
  isRules,
  isSingle,
  listGroups,
  listKinds,
  within,
} from './lists'
import { useHosts, useMachineActions } from './machines'
import { OwnCertificate } from './OwnCertificate'
import styles from './proxmox.module.css'
import { NoUpdates, Sources } from './Sources'

/** Everything a host and its cluster can be told besides machines. */
function Overview({ app }: { app: App }) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const words = search.trim().toLowerCase()
  const groups = listGroups
    .map(([group, kinds]) => ({
      group,
      kinds: kinds.filter((kind) =>
        [t(`entries.kinds.${kind}.title`), t(`entries.kinds.${kind}.text`), kind].some((text) =>
          text.toLowerCase().includes(words),
        ),
      ),
    }))
    .filter(({ kinds }) => kinds.length > 0)
  return (
    <Stage title={t('entries.title')} description={t('entries.text')}>
      <SearchField label={t('entries.search')} value={search} onSearch={setSearch} />
      {groups.map(({ group, kinds }) => (
        <Section key={group} title={t(`entries.groups.${group}`)}>
          <DirectoryCard>
            {kinds.map((kind) => (
              <Row
                key={kind}
                title={t(`entries.kinds.${kind}.title`)}
                description={t(`entries.kinds.${kind}.text`)}
                link={<Link to="/a/$app/$" params={{ app: app.id, _splat: `admin/${kind}` }} />}
              />
            ))}
          </DirectoryCard>
        </Section>
      ))}
      {groups.length === 0 && <p className={styles.explain}>{t('ui.noMatch')}</p>}
    </Stage>
  )
}

/** What the host has written down, and does only when somebody says so. */
function Waiting({ app, which, waiting }: { app: App; which: Which; waiting: string }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const actions = useMachineActions(app)
  const [asked, setAsked] = useState(false)
  const { kind, node } = which
  // Virtual networks are one thing for all hosts.
  const input = kind === 'network' ? { kind, node } : { kind }
  const object = kind === 'network' ? (node ?? '') : 'cluster'
  const what = kind === 'network' ? 'network' : 'nets'
  const forget = () =>
    attempt(t('entries.failed.forget'), async () => {
      await actConfirmed(app, { action: 'changes.forget', object }, input)
      toast.done(t('machines.forgotten'))
    })
  return (
    <>
      <Notice
        title={t('entries.waiting')}
        text={t(`entries.waitingText.${what}`)}
        actions={
          actions.can('changes.apply') && (
            <>
              <Button size="small" onClick={() => void forget()}>
                {t('machines.forget')}
              </Button>
              <Button
                size="small"
                look="primary"
                onClick={() => {
                  setAsked(true)
                }}
              >
                {t('entries.apply')}
              </Button>
            </>
          )
        }
      />
      <Disclosure label={t('entries.whatChanges')}>
        <pre className={styles.change}>{waiting}</pre>
      </Disclosure>
      {asked && (
        <ConfirmDialog
          open
          onClose={() => {
            setAsked(false)
          }}
          title={t(`entries.askApply.${what}`, { name: node })}
          description={t(`entries.askApplyText.${what}`)}
          confirm={t('entries.apply')}
          {...(kind === 'network' && {
            typed: { text: object, label: t('users.typeName', { name: object }) },
          })}
          onConfirm={() => {
            setAsked(false)
            const deed = { action: 'changes.apply', object, typed: object }
            void actions.follow(t('entries.failed.apply'), t('entries.done.apply'), () =>
              actConfirmed(app, deed, input),
            )
          }}
        />
      )}
    </>
  )
}

/** Our key may only look at this. */
function MoreRights({ right }: { right: string }) {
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
function Settings({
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
      return field.otherwise === undefined
        ? t('entries.notSet')
        : t('machines.standard', { value: field.otherwise })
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
        {[...fields.filter(isSet), ...fields.filter((field) => !isSet(field))].map((field) => (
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
  const query = { ...queryOf(which), id }
  const { data, error } = useRead<HostEntry & { digest: string | null }>(app, 'entry', query)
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

function Entries({
  app,
  which,
  list,
  opened,
}: {
  app: App
  which: Which
  list: HostList
  /** From the address. */
  opened: string | undefined
}) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const navigate = useNavigate()
  const { can } = useMachineActions(app)
  const { titleOf, say } = useEntryWords()
  const [asked, setAsked] = useState<HostEntry>()
  const [service, setService] = useState<{ service: string; what: (typeof deeds)[number] }>()
  const { kind, in: parent } = which
  const inner = within[kind]
  const columns = columnsOf(kind, list.entries)
  const mayChange = can('entry.change') && list.change !== null && list.lacks === null
  const mayPartition = can('disk.partition') && list.lacks === null
  const mayDelete = can('entry.delete') && list.remove && list.lacks === null
  const go = (path: string) =>
    void navigate({ to: '/a/$app/$', params: { app: app.id, _splat: `admin/${path}` } })
  const here = [kind, parent].filter(Boolean).join('/')
  const move = (entry: HostEntry, to: number) =>
    attempt(t('entries.failed.change', { name: entry.id }), async () => {
      const deed = { action: 'entry.change', object: objectOf(which, entry.id) }
      const input = { ...queryOf(which), id: entry.id, set: { moveto: String(to) }, unset: [] }
      await actConfirmed(app, deed, input)
    })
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
                    go(`${inner}/${entry.id}`)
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
                    go(`${here}/${entry.id}`)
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
              ? `admin/disks${entry.id}`
              : inner
                ? `admin/${inner}/${entry.id}`
                : mayChange && !entry.ours
                  ? `admin/${here}/${entry.id}`
                  : undefined
          return to ? <Link to="/a/$app/$" params={{ app: app.id, _splat: to }} /> : undefined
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
              const deed = { action: 'entry.delete', object: objectOf(which, id), typed: id }
              await actConfirmed(app, deed, { ...queryOf(which), id })
              toast.done(t('entries.done.delete', { name }))
            })
          }}
        />
      )}
    </>
  )
}

/** One of the lists, whichever it is. */
function ListPage({
  app,
  kind,
  parent,
  opened,
}: {
  app: App
  kind: HostListKind
  parent: string | undefined
  opened: string | undefined
}) {
  const { t } = useTranslation()
  const hosts = useHosts(app)
  const { can, follow } = useMachineActions(app)
  const [chosen, setChosen] = useState('')
  const [making, setMaking] = useState(false)
  const nodes = (hosts.data?.nodes ?? []).filter(({ online }) => online).map(({ name }) => name)
  const node = isOfNode(kind) ? (nodes.find((one) => one === chosen) ?? nodes[0]) : undefined
  const which: Which = { kind, node, in: parent }
  const from = useRead<HostList>(app, 'list', queryOf(which), {
    every: 30,
    off: isOfNode(kind) && node === undefined,
  })
  const list = from.data
  const outer = above(kind)
  const mayMake = can('entry.make') && list?.make != null && list.lacks === null
  const back = outer ? `admin/${outer}` : 'admin'
  const make = mayMake && (
    <Button
      look="primary"
      icon="plus"
      onClick={() => {
        setMaking(true)
      }}
    >
      {t('entries.make')}
    </Button>
  )
  return (
    <Stage
      title={parent ?? t(`entries.kinds.${kind}.title`)}
      description={t(`entries.kinds.${kind}.text`)}
      width={isSingle(kind) ? 'settings' : 'full'}
      actions={
        <>
          <Link
            to="/a/$app/$"
            params={{ app: app.id, _splat: back }}
            className={buttonClass({ icon: true })}
          >
            <Icon name="arrow-left" size={16} />
            {outer ? t(`entries.kinds.${outer}.title`) : t('entries.title')}
          </Link>
          {kind === 'updates' && can('updates.look') && list?.lacks === null && node && (
            <Button
              icon="reload"
              onClick={() =>
                void follow(t('entries.failed.look'), t('entries.done.look'), () =>
                  act(app, 'updates.look', { node }),
                )
              }
            >
              {t('entries.look')}
            </Button>
          )}
          {kind === 'certificates' && can('certificate.set') && list?.lacks === null && node && (
            <OwnCertificate
              app={app}
              node={node}
              isOwn={list.entries.some(({ id }) => id === 'pveproxy-ssl.pem')}
            />
          )}
          {make}
        </>
      }
    >
      {isOfNode(kind) && nodes.length > 1 && node && (
        <Segmented
          label={t('hosts.host')}
          value={node}
          onChange={setChosen}
          options={nodes.map((value) => ({ value, label: value }))}
        />
      )}
      <Loaded from={from}>
        {(found) => (
          <>
            {found.lacks !== null && <MoreRights right={found.lacks} />}
            {found.waiting !== null && <Waiting app={app} which={which} waiting={found.waiting} />}
            {kind === 'updates' && node && (
              <NoUpdates
                app={app}
                node={node}
                mayChange={can('source.free') && found.lacks === null}
              />
            )}
            {kind === 'updates' && found.entries.length > 0 && (
              <p className={styles.explain}>{t('entries.install')}</p>
            )}
            {isSingle(kind) ? (
              <Settings
                key={node ?? ''}
                app={app}
                which={which}
                list={found}
                mayChange={can('entry.change') && found.lacks === null}
              />
            ) : found.entries.length === 0 ? (
              <EmptyState
                title={t(kind === 'updates' ? 'entries.current' : 'entries.none')}
                text={t(`entries.kinds.${kind}.text`)}
                action={make}
              />
            ) : (
              <Entries app={app} which={which} list={found} opened={opened} />
            )}
            {kind === 'updates' && node && (
              <Sources
                app={app}
                node={node}
                mayChange={can('source.switch') && found.lacks === null}
              />
            )}
            {making && (
              <EntrySheet
                app={app}
                which={which}
                list={found}
                onClose={() => {
                  setMaking(false)
                }}
              />
            )}
          </>
        )}
      </Loaded>
    </Stage>
  )
}

/** Everything under `/a/<proxmox>/admin/`: `users`, `users/marco@pve`, `keys/marco@pve/home`. */
export function AdminPages({ app, path }: { app: App; path: readonly string[] }) {
  const [wanted, ...rest] = path
  if (!wanted) return <Overview app={app} />
  const kind = listKinds.find((one) => one === wanted)
  const isInner = kind !== undefined && above(kind) !== undefined
  // A pool can lie in another one, and then has a slash in its name.
  const [parent, ...ids] = isInner
    ? kind === 'members'
      ? [rest.join('/')]
      : rest
    : [undefined, ...rest]
  if (!kind || (isInner && !parent)) return <NotFoundPage />
  const opened = ids.join('/')
  return (
    <ListPage
      // The next list begins without the search and the sheets of the last one.
      key={`${kind} ${parent ?? ''}`}
      app={app}
      kind={kind}
      parent={parent}
      opened={opened || undefined}
    />
  )
}
