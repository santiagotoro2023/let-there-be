import type { App, HostImage, HostStorage, HostTask } from '@let-there-be/shared'
import { useNavigate } from '@tanstack/react-router'
import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { Stage } from '../../app/shell'
import { sizeIn } from '../../i18n/format'
import {
  Button,
  Card,
  ConfirmDialog,
  IconButton,
  LinkButton,
  Meter,
  Progress,
  Menu,
  Section,
  Segmented,
  Status,
  Table,
  TabPanel,
  Tabs,
  toast,
} from '../../ui'
import { Console } from '../Console'
import { useSendings } from '../sending'
import { actConfirmed, useRead } from '../service'
import { LogTab } from './HostLog'
import { ImageSheet, type ImageKind } from './ImageSheet'
import { NodeCards } from './Cards'
import { LoadHistory } from './LoadHistory'
import {
  useHosts,
  useMachines,
  useMachineActions,
  useMachineWords,
  type MachineActions,
} from './machines'
import styles from './proxmox.module.css'
import { TaskTable } from './TaskTable'

function Storages({ storages }: { storages: readonly HostStorage[] }) {
  const { t } = useTranslation()
  const { amount, percent } = useMachineWords()
  const uses = ['images', 'rootdir', 'iso', 'vztmpl', 'import', 'backup', 'snippets'] as const
  return (
    <Table
      label={t('hosts.storages')}
      entries={storages}
      idOf={({ name, node }) => `${node}/${name}`}
      nameOf={({ name }) => name}
      sortedBy={{ id: 'name', desc: false }}
      columns={[
        {
          id: 'name',
          header: t('machines.name'),
          cell: ({ name }) => name,
          sortBy: ({ name }) => name,
        },
        {
          id: 'node',
          extra: new Set(storages.map(({ node }) => node)).size < 2,
          header: t('hosts.host'),
          cell: ({ node, shared }) => (shared ? t('hosts.everywhere') : node),
          sortBy: ({ node }) => node,
        },
        {
          id: 'state',
          header: t('apps.state'),
          cell: ({ available }) => (
            <Status
              tone={available ? 'ok' : 'bad'}
              word={t(available ? 'hosts.available' : 'hosts.unavailable')}
            />
          ),
        },
        {
          id: 'content',
          header: t('hosts.content'),
          cell: ({ content }) =>
            content
              .map((one) => {
                const known = uses.find((use) => use === one)
                return known ? t(`hosts.contents.${known}`) : one
              })
              .join(', '),
        },
        {
          id: 'used',
          header: t('hosts.used'),
          align: 'end',
          cell: ({ disk }) =>
            disk.used === null || disk.total === 0
              ? t('ui.notMeasured')
              : `${amount(disk)} (${percent(disk.used / disk.total)})`,
          sortBy: ({ disk }) => (disk.total > 0 ? (disk.used ?? 0) / disk.total : 0),
        },
        { id: 'type', extra: true, header: t('hosts.type'), cell: ({ type }) => type },
      ]}
    />
  )
}

/** What this browser is sending to a host. */
function OnTheWay({ app }: { app: App }) {
  const { t } = useTranslation()
  const { locale } = useMachineWords()
  const sendings = useSendings(app)
  if (sendings.length === 0) return null
  return (
    <Card>
      {sendings.map(({ id, name, done, total, stop }) => (
        <div key={id} className={styles.sending}>
          <Progress
            label={name}
            value={done}
            max={total}
            amount={
              done < total
                ? t('tasks.progress', { done: sizeIn(locale, done), total: sizeIn(locale, total) })
                : t('hosts.checking')
            }
          />
          <LinkButton onClick={stop} aria-label={t('hosts.stopSending', { name })}>
            {t('hosts.stop')}
          </LinkButton>
        </div>
      ))}
    </Card>
  )
}

function Images({ app, nodes, actions }: { app: App; nodes: string[]; actions: MachineActions }) {
  const { t } = useTranslation()
  const { locale } = useMachineWords()
  const from = useRead<{ images: HostImage[] }>(app, 'images', {}, { every: 30 })
  const [fetching, setFetching] = useState<{ node: string; kind: ImageKind }>()
  const [asked, setAsked] = useState<HostImage>()
  const kinds = ['disk', 'disc', 'template'] as const
  const [first = ''] = nodes
  return (
    <Section
      title={t('hosts.images')}
      description={t('hosts.imagesText')}
      action={
        actions.can('image.fetch') &&
        first && (
          <Menu
            trigger={<Button icon="plus">{t('hosts.addImage')}</Button>}
            groups={nodes.map((node) => ({
              ...(nodes.length > 1 && { label: node }),
              entries: kinds.map((kind) => ({
                ...{ label: t(`machines.imageOf.${kind}`), leads: true },
                onSelect: () => {
                  setFetching({ node, kind })
                },
              })),
            }))}
          />
        )
      }
    >
      <OnTheWay app={app} />
      <Loaded from={from}>
        {({ images }) =>
          images.length === 0 ? (
            <p className={styles.explain}>{t('hosts.noImages')}</p>
          ) : (
            <Table
              label={t('hosts.images')}
              entries={images}
              idOf={({ id, node }) => `${node}/${id}`}
              nameOf={({ name }) => name}
              sortedBy={{ id: 'name', desc: false }}
              {...(actions.can('image.delete') && {
                menu: (image: HostImage) => [
                  {
                    entries: [
                      {
                        ...{ label: t('hosts.deleteImage'), icon: 'trash' as const },
                        ...{ destructive: true, leads: true },
                        onSelect: () => {
                          setAsked(image)
                        },
                      },
                    ],
                  },
                ],
              })}
              columns={[
                {
                  id: 'name',
                  header: t('machines.name'),
                  cell: ({ name }) => name,
                  sortBy: ({ name }) => name,
                },
                {
                  id: 'kind',
                  header: t('machines.kindLabel'),
                  cell: ({ kind }) => t(`machines.imageOf.${kind}`),
                  sortBy: ({ kind }) => kind,
                },
                {
                  id: 'storage',
                  header: t('machines.storage'),
                  cell: ({ storage, node }) => (nodes.length > 1 ? `${storage}, ${node}` : storage),
                },
                {
                  id: 'size',
                  header: t('ui.size'),
                  align: 'end',
                  cell: ({ size }) => sizeIn(locale, size),
                  sortBy: ({ size }) => size,
                },
              ]}
            />
          )
        }
      </Loaded>
      {fetching && (
        <ImageSheet
          app={app}
          {...fetching}
          actions={actions}
          onClose={() => {
            setFetching(undefined)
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
          title={t('hosts.askDeleteImage', { name: asked.name })}
          description={t('hosts.askDeleteImageText')}
          confirm={t('hosts.deleteImage')}
          onConfirm={() => {
            const { id: image, node, name } = asked
            setAsked(undefined)
            void actions.follow(
              t('hosts.imageNotDeleted', { name }),
              t('hosts.imageDeleted', { name }),
              () => actConfirmed(app, { action: 'image.delete', object: image }, { node, image }),
            )
          }}
        />
      )}
    </Section>
  )
}

/** Off and on again, for the computer itself. */
function HostPower({ app, node }: { app: App; node: string }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { data } = useMachines(app)
  const [asked, setAsked] = useState<'restart' | 'shutdown'>()
  const all = (data?.machines ?? []).filter((one) => one.node === node)
  const count = all.filter(({ state }) => state === 'running').length
  const entry = (what: 'restart' | 'shutdown', icon: 'reload' | 'power') => ({
    ...{ label: t(`hosts.power.${what}`), icon, leads: true, destructive: true },
    onSelect: () => {
      setAsked(what)
    },
  })
  return (
    <>
      <Menu
        trigger={<IconButton icon="more-horizontal" label={t('ui.actionsFor', { name: node })} />}
        groups={[{ entries: [entry('restart', 'reload'), entry('shutdown', 'power')] }]}
      />
      {asked && (
        <ConfirmDialog
          open
          destructive
          onClose={() => {
            setAsked(undefined)
          }}
          title={t(`hosts.power.ask.${asked}`, { name: node })}
          description={[
            t(`hosts.power.askText.${asked}`, { count }),
            all.some(({ own }) => own) && t('hosts.power.own'),
          ]
            .filter(Boolean)
            .join(' ')}
          typed={{ text: node, label: t('users.typeName', { name: node }) }}
          confirm={t(`hosts.power.${asked}`)}
          onConfirm={() => {
            setAsked(undefined)
            void attempt(t(`hosts.power.failed.${asked}`, { name: node }), async () => {
              const deed = { action: `host.${asked}`, object: node, typed: node }
              await actConfirmed(app, deed, { node })
              toast.done(t(`hosts.power.done.${asked}`, { name: node }))
            })
          }}
        />
      )}
    </>
  )
}

const tabs = ['overview', 'storages', 'images', 'tasks', 'log', 'shell'] as const

/** The command line of a host. It asks for a user of its own, whatever the key may do. */
function Shell({ app, nodes }: { app: App; nodes: string[] }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [chosen, setChosen] = useState('')
  const node = nodes.find((one) => one === chosen) ?? nodes[0]
  if (node === undefined) return <p className={styles.explain}>{t('hosts.offline')}</p>
  return (
    <Console
      key={node}
      app={app}
      id="console.host"
      input={{ node }}
      note={t('hosts.shellText')}
      name={node}
      moreRights={
        <Button
          onClick={() => void navigate({ to: '/guide/proxmox/$step', params: { step: 'rights' } })}
        >
          {t('hosts.moreRights')}
        </Button>
      }
    >
      {nodes.length > 1 && (
        <Segmented
          label={t('hosts.host')}
          value={node}
          onChange={setChosen}
          options={nodes.map((value) => ({ value, label: value }))}
        />
      )}
    </Console>
  )
}

function Tasks({ app }: { app: App }) {
  const from = useRead<{ tasks: HostTask[] }>(app, 'host.tasks', {}, { every: 15 })
  return <Loaded from={from}>{({ tasks }) => <TaskTable app={app} tasks={tasks} />}</Loaded>
}

/** The computers that machines run on, with what they keep and do. */
export function HostsPage({ app }: { app: App }) {
  const { t } = useTranslation()
  const hosts = useHosts(app)
  const { amount, percent, uptime } = useMachineWords()
  const actions = useMachineActions(app)
  const [tab, setTab] = useState<(typeof tabs)[number]>('overview')
  return (
    <Stage
      title={t('hosts.title')}
      description={
        hosts.data?.cluster ? t('hosts.cluster', { name: hosts.data.cluster }) : t('hosts.text')
      }
    >
      <Loaded from={hosts}>
        {({ nodes, storages }) => (
          <Tabs
            label={t('hosts.title')}
            value={tab}
            onChange={setTab}
            tabs={tabs
              .filter((value) => value !== 'shell' || actions.can('console.host'))
              .map((value) => ({ value, label: t(`hosts.tabs.${value}`) }))}
          >
            <TabPanel value={tab}>
              {tab === 'overview' &&
                nodes.map((node) => (
                  <Fragment key={node.name}>
                    <Section
                      title={node.name}
                      description={
                        node.online
                          ? t('hosts.runningFor', { time: uptime(node.uptime) })
                          : t('hosts.offline')
                      }
                      action={
                        node.online &&
                        actions.can('host.restart') && <HostPower app={app} node={node.name} />
                      }
                    >
                      {node.online && (
                        <Card>
                          <div className={styles.meters}>
                            <Meter
                              label={t('machines.processor')}
                              value={node.processor}
                              max={1}
                              amount={t('machines.ofCores', {
                                used: percent(node.processor),
                                count: node.cores,
                              })}
                            />
                            <Meter
                              label={t('machines.memory')}
                              value={node.memory.used ?? 0}
                              max={node.memory.total}
                              amount={amount(node.memory)}
                              note={t('machines.nearlyFull')}
                            />
                            <Meter
                              label={t('hosts.systemDisk')}
                              value={node.disk.used ?? 0}
                              max={node.disk.total}
                              amount={amount(node.disk)}
                              note={t('machines.nearlyFull')}
                            />
                          </div>
                        </Card>
                      )}
                    </Section>
                    {node.online && <NodeCards app={app} node={node.name} />}
                    {node.online && (
                      <LoadHistory app={app} read="host.history" of={{ node: node.name }} />
                    )}
                  </Fragment>
                ))}
              {tab === 'storages' && <Storages storages={storages} />}
              {tab === 'images' && (
                <Images
                  app={app}
                  nodes={nodes.filter(({ online }) => online).map(({ name }) => name)}
                  actions={actions}
                />
              )}
              {tab === 'tasks' && <Tasks app={app} />}
              {tab === 'log' && (
                <LogTab
                  app={app}
                  nodes={nodes.filter(({ online }) => online).map(({ name }) => name)}
                />
              )}
              {tab === 'shell' && (
                <Shell
                  app={app}
                  nodes={nodes.filter(({ online }) => online).map(({ name }) => name)}
                />
              )}
            </TabPanel>
          </Tabs>
        )}
      </Loaded>
    </Stage>
  )
}
