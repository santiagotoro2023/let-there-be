import type {
  App,
  HostTask,
  MachineBackup,
  MachineDetails,
  MachineSnapshot,
} from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { Stage } from '../../app/shell'
import { agoIn, minutesSince, sizeIn } from '../../i18n/format'
import { refusal } from '../../server/api'
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Menu,
  Meter,
  Notice,
  Row,
  Section,
  Segmented,
  TabPanel,
  Table,
  Tabs,
  toast,
} from '../../ui'
import { Console } from '../Console'
import { act, actConfirmed, useRead } from '../service'
import {
  useBusy,
  useMachine,
  useMachineActions,
  useMachineWords,
  type MachineActions,
} from './machines'
import { LoadHistory } from './LoadHistory'
import { MachineQuestions } from './MachineQuestions'
import { MachineState } from './MachinesPanel'
import styles from './proxmox.module.css'
import { FirewallTab } from './FirewallTab'
import { SettingsTab } from './SettingsTab'
import { TaskTable } from './TaskTable'

interface PanelProps {
  app: App
  machine: MachineDetails
  actions: MachineActions
}

/** Mostly it is over soon. If the host was cut off in between, only its root can take it away. */
function Lock({ lock, id, kind }: Pick<MachineDetails, 'lock' | 'id' | 'kind'>) {
  const { t } = useTranslation()
  if (lock === null || lock === 'suspended') return null
  const known = locks.find((one) => one === lock)
  return (
    <Notice
      title={known ? t(`machines.locks.${known}`) : t('machines.locked', { lock })}
      text={t('machines.lockedText', {
        command: `${kind === 'vm' ? 'qm' : 'pct'} unlock ${id}`,
      })}
    />
  )
}
/** What Proxmox gives as the reason (`qm.conf`, `lock`). */
const locks = [
  ...(['backup', 'clone', 'create', 'migrate', 'rollback', 'snapshot'] as const),
  'snapshot-delete',
] as const

function Overview({ app, machine }: PanelProps) {
  const { t } = useTranslation()
  const { amount, percent, uptime } = useMachineWords()
  const { id, state, processor, cores, memory, disk, addresses, agent, system, filled } = machine
  const isOn = state === 'running' || state === 'paused'
  const noAddress = agent === 'off' ? 'agentOff' : agent === 'silent' ? 'agentSilent' : 'noAddress'
  return (
    <>
      <Lock {...machine} />
      {isOn && (
        <Section title={t('machines.now')}>
          <Card>
            <div className={styles.meters}>
              <Meter
                label={t('machines.processor')}
                value={processor}
                max={1}
                amount={t('machines.ofCores', { used: percent(processor), count: cores })}
              />
              <Meter
                label={t('machines.memory')}
                value={memory.used ?? 0}
                max={memory.total}
                amount={amount(memory)}
                note={t('machines.nearlyFull')}
              />
              {disk.used !== null && (
                <Meter
                  label={t('machines.disk')}
                  value={disk.used}
                  max={disk.total}
                  amount={amount(disk)}
                  note={t('machines.nearlyFull')}
                />
              )}
            </div>
          </Card>
        </Section>
      )}
      {filled.length > 0 && (
        <Section title={t('machines.filled')}>
          <Card>
            <div className={styles.places}>
              {filled.map(({ place, used, total }) => (
                <Meter
                  key={place}
                  label={place}
                  value={used}
                  max={total}
                  amount={amount({ used, total })}
                  note={t('machines.nearlyFull')}
                />
              ))}
            </div>
          </Card>
        </Section>
      )}
      <Section title={t('machines.details')}>
        <Card>
          {system !== null && <Row title={t('machines.system')} value={system} />}
          <Row
            title={t('machines.address')}
            {...(addresses.length > 0
              ? { value: addresses.join(', ') }
              : { description: t(isOn ? `machines.${noAddress}` : 'machines.addressLater') })}
          />
          {isOn && <Row title={t('machines.uptime')} value={uptime(machine.uptime)} />}
          {!isOn && (
            <>
              <Row title={t('machines.coresLabel')} value={String(cores)} />
              <Row title={t('machines.memory')} value={amount({ ...memory, used: null })} />
            </>
          )}
          {disk.used === null && <Row title={t('machines.disk')} value={amount(disk)} />}
          <Row title={t('hosts.host')} value={machine.node} />
          {machine.tags.length > 0 && (
            <Row title={t('machines.tags')} value={machine.tags.join(', ')} />
          )}
        </Card>
      </Section>
      <LoadHistory app={app} read="history" of={{ id }} />
    </>
  )
}

function Snapshots({ app, machine, actions }: PanelProps) {
  const { t } = useTranslation()
  const { locale } = useMachineWords()
  const { id, name, state } = machine
  const from = useRead<{ snapshots: MachineSnapshot[] }>(app, 'snapshots', { id })
  const [asked, setAsked] = useState<{ snapshot: string; what: 'restore' | 'delete' }>()
  const take = actions.can('snapshot.make') && !machine.template && (
    <Button
      icon="save"
      disabled={machine.lock !== null}
      onClick={() => {
        actions.openForm(machine, 'snapshot')
      }}
    >
      {t('machines.takeSnapshot')}
    </Button>
  )
  const run = ({ snapshot, what }: { snapshot: string; what: 'restore' | 'delete' }) => {
    setAsked(undefined)
    const values = { name, snapshot }
    // It goes on if it was on, as somebody expects who only wanted to undo something.
    const isOn = what === 'restore' && state === 'running'
    void actions.follow(
      t(`machines.failed.snapshots.${what}`, values),
      t(`machines.done.snapshots.${what}`, values),
      () =>
        actConfirmed(
          app,
          {
            ...{ action: `snapshot.${what}`, object: id },
            ...((what === 'restore' || machine.protected) && { typed: name }),
          },
          { id, name: snapshot, ...(isOn && { start: true }) },
        ),
    )
  }
  return (
    <Loaded from={from}>
      {({ snapshots }) => (
        <>
          {snapshots.length === 0 ? (
            <EmptyState
              title={t('machines.noSnapshots')}
              text={t('machines.snapshotsText')}
              action={take}
            />
          ) : (
            <Section
              title={t('machines.tabs.snapshots')}
              description={t('machines.snapshotsText')}
              action={take}
            >
              <Card>
                {snapshots.map((one) => (
                  <Row
                    key={one.name}
                    title={one.name}
                    description={[
                      one.text,
                      one.at && agoIn(locale, minutesSince(one.at)),
                      one.memory && t('machines.hasMemory'),
                      one.current && t('machines.latestSnapshot'),
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    end={
                      <>
                        {actions.can('snapshot.restore') && (
                          <Button
                            size="small"
                            onClick={() => {
                              setAsked({ snapshot: one.name, what: 'restore' })
                            }}
                          >
                            {t('machines.snapshotDo.restore')}
                          </Button>
                        )}
                        {actions.can('snapshot.delete') && (
                          <IconButton
                            icon="trash"
                            size="small"
                            label={t('machines.deleteSnapshot', { name: one.name })}
                            onClick={() => {
                              setAsked({ snapshot: one.name, what: 'delete' })
                            }}
                          />
                        )}
                      </>
                    }
                  />
                ))}
              </Card>
            </Section>
          )}
          {asked && (
            <ConfirmDialog
              open
              destructive
              onClose={() => {
                setAsked(undefined)
              }}
              title={t(`machines.snapshotAsk.${asked.what}`, { name, snapshot: asked.snapshot })}
              description={t(`machines.snapshotAskText.${asked.what}`)}
              confirm={t(`machines.snapshotDo.${asked.what}`)}
              {...(asked.what === 'restore' && {
                typed: { text: name, label: t('users.typeName', { name }) },
              })}
              onConfirm={() => {
                run(asked)
              }}
            />
          )}
        </>
      )}
    </Loaded>
  )
}

type BackupDeed = 'restore' | 'replace' | 'delete'

function Backups({ app, machine, actions }: PanelProps) {
  const { t } = useTranslation()
  const { locale } = useMachineWords()
  const { attempt } = useProblems()
  const { id, name, state } = machine
  const from = useRead<{ backups: MachineBackup[] }>(app, 'backups', { id })
  const [asked, setAsked] = useState<{ backup: MachineBackup; what: BackupDeed }>()
  const backUp = actions.can('backup.make') && (
    <Button
      icon="archive"
      disabled={machine.lock !== null}
      onClick={() => void actions.backUp(machine)}
    >
      {t('machines.backUp')}
    </Button>
  )
  const run = ({ backup, what }: { backup: MachineBackup; what: BackupDeed }) => {
    setAsked(undefined)
    const input = { id, backup: backup.id, ...(what === 'restore' && { name: `${name}-restored` }) }
    void actions.follow(
      t(`machines.failed.backups.${what}`, { name }),
      t(`machines.done.backups.${what}`, { name }),
      () =>
        actConfirmed(
          app,
          { action: `backup.${what}`, object: id, ...(what !== 'restore' && { typed: name }) },
          input,
        ),
    )
  }
  const keep = (backup: MachineBackup) =>
    attempt(t('machines.failed.keep'), async () => {
      await act(app, 'backup.change', { id, backup: backup.id, protected: !backup.protected })
      toast.done(t(backup.protected ? 'machines.keptNoLonger' : 'machines.kept'))
    })
  return (
    <Loaded from={from}>
      {({ backups }) =>
        backups.length === 0 ? (
          <EmptyState
            title={t('machines.noBackups')}
            text={t('machines.noBackupsText', { name })}
            action={backUp}
          />
        ) : (
          <Section title={t('machines.tabs.backups')} count={backups.length} action={backUp}>
            <Table
              label={t('machines.tabs.backups')}
              entries={backups}
              idOf={(backup) => backup.id}
              nameOf={({ at }) => agoIn(locale, minutesSince(at))}
              sortedBy={{ id: 'when', desc: false }}
              menu={(backup) =>
                [
                  {
                    entries: actions.can('backup.restore')
                      ? [
                          {
                            ...{ label: t('machines.backupDo.restore'), icon: 'copy' as const },
                            leads: true,
                            onSelect: () => {
                              setAsked({ backup, what: 'restore' })
                            },
                          },
                          {
                            ...{ label: t('machines.backupDo.replace'), icon: 'undo' as const },
                            ...{ leads: true, disabled: state !== 'stopped' },
                            onSelect: () => {
                              setAsked({ backup, what: 'replace' })
                            },
                          },
                          {
                            label: t(backup.protected ? 'machines.unprotect' : 'machines.protect'),
                            icon: 'lock' as const,
                            onSelect: () => void keep(backup),
                          },
                        ]
                      : [],
                  },
                  {
                    entries: actions.can('backup.delete')
                      ? [
                          {
                            ...{ label: t('machines.backupDo.delete'), icon: 'trash' as const },
                            ...{ destructive: true, leads: true, disabled: backup.protected },
                            onSelect: () => {
                              setAsked({ backup, what: 'delete' })
                            },
                          },
                        ]
                      : [],
                  },
                ].filter(({ entries }) => entries.length > 0)
              }
              columns={[
                {
                  id: 'when',
                  header: t('machines.when'),
                  cell: ({ at }) => agoIn(locale, minutesSince(at)),
                  sortBy: ({ at }) => minutesSince(at),
                },
                { id: 'notes', header: t('machines.notes'), cell: ({ notes }) => notes },
                {
                  id: 'place',
                  header: t('machines.storage'),
                  cell: ({ storage }) => storage,
                  sortBy: ({ storage }) => storage,
                },
                {
                  id: 'protected',
                  header: t('machines.protectedLabel'),
                  cell: (one) => (one.protected ? t('machines.yes') : t('machines.no')),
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
            {asked && (
              <ConfirmDialog
                open
                destructive={asked.what !== 'restore'}
                onClose={() => {
                  setAsked(undefined)
                }}
                title={t(`machines.backupAsk.${asked.what}`, { name })}
                description={t(`machines.backupAskText.${asked.what}`, {
                  name: `${name}-restored`,
                })}
                confirm={t(`machines.backupDo.${asked.what}`)}
                {...(asked.what !== 'restore' && {
                  typed: { text: name, label: t('users.typeName', { name }) },
                })}
                onConfirm={() => {
                  run(asked)
                }}
              />
            )}
          </Section>
        )
      }
    </Loaded>
  )
}

const consoles = ['screen', 'text'] as const

/** A container has only text. A virtual machine has it too if it was given a serial port. */
function ConsoleTab({ app, machine, actions }: PanelProps) {
  const { t } = useTranslation()
  const { id, name, kind, state, settings } = machine
  const hasSerial = settings.some(({ key, value }) => /^serial\d$/.test(key) && value !== null)
  const isTextOnly = settings.some(({ key, value }) => key === 'vga' && value?.startsWith('serial'))
  const kinds = consoles.filter(
    (one) =>
      actions.can(`console.${one}`) &&
      (one === 'screen' ? kind === 'vm' : kind === 'container' || hasSerial),
  )
  const [chosen, setChosen] = useState<(typeof consoles)[number]>(isTextOnly ? 'text' : 'screen')
  const now = kinds.find((one) => one === chosen) ?? kinds[0]
  if (state !== 'running') {
    return (
      <EmptyState
        title={t('machines.consoleOff')}
        text={t('machines.consoleOffText')}
        action={
          actions.can('machine.start') &&
          state === 'stopped' &&
          !machine.template && (
            <Button
              icon="play"
              disabled={machine.lock !== null}
              onClick={() => void actions.start(machine)}
            >
              {t('machines.do.start')}
            </Button>
          )
        }
      />
    )
  }
  if (!now) return null
  return (
    <Console key={now} app={app} id={`console.${now}`} input={{ id }} name={name}>
      {kinds.length > 1 && (
        <Segmented
          label={t('machines.tabs.console')}
          value={now}
          onChange={setChosen}
          options={kinds.map((value) => ({ value, label: t(`machines.consoles.${value}`) }))}
        />
      )}
    </Console>
  )
}

function Activity({ app, machine: { id } }: PanelProps) {
  const { t } = useTranslation()
  const from = useRead<{ tasks: HostTask[] }>(app, 'tasks', { id }, { every: 15 })
  return (
    <Loaded from={from}>
      {({ tasks }) =>
        tasks.length === 0 ? (
          <EmptyState title={t('machines.noTasks')} text={t('machines.noTasksText')} />
        ) : (
          <TaskTable app={app} tasks={tasks} logOf={id} />
        )
      }
    </Loaded>
  )
}

const panels = {
  ...{ overview: Overview, console: ConsoleTab, snapshots: Snapshots, backups: Backups },
  ...{ settings: SettingsTab, firewall: FirewallTab, tasks: Activity },
}
type Tab = keyof typeof panels
const tabs = Object.keys(panels) as Tab[]

export function MachinePage({ app, id, onLeave }: { app: App; id: string; onLeave: () => void }) {
  const { t } = useTranslation()
  const machine = useMachine(app, id)
  const busy = useBusy(app)
  const actions = useMachineActions(app)
  const { kind } = useMachineWords()
  const [tab, setTab] = useState<Tab>('overview')
  const { data } = machine
  const isGone = refusal(machine.error)?.code === 'not_found'
  if (isGone || !data) {
    return (
      <Stage title={isGone ? t('machines.goneTitle') : t('machines.title')}>
        {isGone ? (
          <EmptyState
            title={t('machines.gone')}
            text={t('machines.goneText')}
            action={<Button onClick={onLeave}>{t('machines.all')}</Button>}
          />
        ) : (
          <Loaded from={machine}>{() => null}</Loaded>
        )}
      </Stage>
    )
  }
  const { name, state, template, lock } = data
  const now = busy.get(name)
  const isOff = state === 'stopped' || state === 'suspended'
  const groups = actions.menuOf(data)
  const Panel = panels[tab]
  const mayLookIn = consoles.some(
    (one) => actions.can(`console.${one}`) && (one === 'text' || data.kind === 'vm'),
  )
  return (
    <Stage
      title={name}
      description={t('machines.where', { kind: kind(data), host: data.node })}
      actions={
        <>
          <MachineState machine={data} busy={now} filled />
          {isOff && !template && actions.can('machine.start') && (
            <Button
              look="primary"
              icon="play"
              busy={now === 'machine.start'}
              disabled={lock !== null && lock !== 'suspended'}
              onClick={() => void actions.start(data)}
            >
              {t('machines.do.start')}
            </Button>
          )}
          {state === 'paused' && actions.can('machine.resume') && (
            <Button look="primary" icon="play" onClick={() => void actions.resume(data)}>
              {t('machines.do.resume')}
            </Button>
          )}
          {state === 'running' && actions.can('machine.shutdown') && (
            <Button
              icon="power"
              busy={now === 'machine.shutdown'}
              disabled={lock !== null}
              onClick={() => {
                actions.ask(data, 'machine.shutdown')
              }}
            >
              {t('machines.do.machine.shutdown')}
            </Button>
          )}
          {groups.length > 0 && (
            <Menu
              trigger={
                <IconButton
                  icon="more-horizontal"
                  look="secondary"
                  label={t('ui.actionsFor', { name })}
                />
              }
              groups={groups}
            />
          )}
        </>
      }
    >
      <Tabs
        label={name}
        value={tab}
        onChange={setTab}
        tabs={tabs
          .filter((value) => value !== 'console' || (mayLookIn && !template))
          .map((value) => ({ value, label: t(`machines.tabs.${value}`) }))}
      >
        <TabPanel value={tab}>
          <Panel app={app} machine={data} actions={actions} />
        </TabPanel>
      </Tabs>
      <MachineQuestions app={app} actions={actions} onDeleted={onLeave} />
    </Stage>
  )
}
