import { useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTellHelper } from '../../app/helper/context'
import { Stage } from '../../app/shell'
import { agoIn, durationIn, useLocale } from '../../i18n/format'
import { NotFoundPage } from '../../pages/errors/ErrorPages'
import { load, loadTimes } from '../../sample/house'
import { changeGuest, power, useGuests, type Guest } from '../../sample/lab'
import {
  Button,
  Card,
  Chart,
  ConfirmDialog,
  EmptyState,
  IconButton,
  linkClass,
  Menu,
  Meter,
  NumberField,
  Row,
  Section,
  Segmented,
  Sheet,
  Status,
  Table,
  TabPanel,
  Tabs,
  toast,
} from '../../ui'
import { MachinesPanel } from './MachinesPanel'
import styles from './proxmox.module.css'
import { useGuestMenu } from './useGuestActions'

const tabs = ['overview', 'snapshots', 'backups', 'console', 'hardware'] as const
const ranges = ['hour', 'day', 'week'] as const

function useNumbers() {
  const locale = useLocale()
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  const percent = new Intl.NumberFormat(locale, { style: 'percent' })
  return {
    locale,
    number: (value: number) => number.format(value),
    percent: (value: number) => percent.format(value / 100),
  }
}

/** The shape of the sample curve, moved so that it ends at what the machine shows right now. */
function endingAt(curve: readonly number[], now: number): number[] {
  const last = curve.at(-1) ?? 0
  return curve.map((value) => Math.min(100, Math.max(0, value - last + now)))
}

function Overview({ guest, onHardware }: { guest: Guest; onHardware: () => void }) {
  const { t } = useTranslation()
  const { locale, number, percent } = useNumbers()
  const [range, setRange] = useState<(typeof ranges)[number]>('hour')
  const { processor, cores, memory, disk, address, uptime, state } = guest
  const off = state === 'stopped'
  const minutes = { hour: 60, day: 24 * 60, week: 7 * 24 * 60 }[range]
  const end = loadTimes.at(-1) ?? 0
  const shape = loadTimes.length - 1
  const nearlyFull = (
    <>
      {t('machines.nearlyFull')}{' '}
      <button type="button" className={linkClass} onClick={onHardware}>
        {t('machines.giveMore')}
      </button>
    </>
  )
  return (
    <>
      <Section title={t('machines.now')}>
        <Card>
          <div className={styles.meters}>
            <Meter
              label={t('home.processor')}
              value={processor}
              max={100}
              amount={t('machines.ofCores', { used: percent(processor), count: cores })}
            />
            <Meter
              label={t('home.memory')}
              value={memory.used}
              max={memory.total}
              amount={t('machines.of', {
                used: number(memory.used),
                total: number(memory.total),
                unit: 'GiB',
              })}
              note={nearlyFull}
            />
            <Meter
              label={t('apps.disk')}
              value={disk.used}
              max={disk.total}
              amount={t('machines.of', {
                used: number(disk.used),
                total: number(disk.total),
                unit: 'GB',
              })}
              note={nearlyFull}
            />
          </div>
        </Card>
      </Section>
      <Section
        title={t('machines.history')}
        action={
          <Segmented
            label={t('machines.range')}
            value={range}
            onChange={setRange}
            options={ranges.map((value) => ({ value, label: t(`machines.ranges.${value}`) }))}
          />
        }
      >
        <Card>
          <div className={styles.chart}>
            <Chart
              label={t('machines.history')}
              times={loadTimes.map((_, i) => end - ((shape - i) / shape) * minutes * 60)}
              series={[
                {
                  label: t('home.processor'),
                  values: off ? load.processor.map(() => 0) : endingAt(load.processor, processor),
                },
                {
                  label: t('home.memory'),
                  values: off
                    ? load.memory.map(() => 0)
                    : endingAt(load.memory, (memory.used / memory.total) * 100),
                },
              ]}
              format={percent}
              max={100}
              height={220}
            />
          </div>
        </Card>
      </Section>
      <Section title={t('machines.details')}>
        <Card>
          <Row title={t('apps.address')} value={address ?? t('machines.noAddress')} />
          <Row
            title={t('machines.uptime')}
            value={off ? t('machines.states.stopped') : durationIn(locale, uptime)}
          />
          <Row title={t('hosts.host')} value={guest.host} />
        </Card>
      </Section>
    </>
  )
}

function Snapshots({ guest }: { guest: Guest }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { snapshot } = useGuestMenu()
  const [asked, setAsked] = useState<{ name: string; what: 'rollBack' | 'delete' }>()
  const { id, name, snapshots } = guest
  const take = (
    <Button
      icon="save"
      onClick={() => {
        snapshot(guest)
      }}
    >
      {t('machines.takeSnapshot')}
    </Button>
  )
  return (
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
                description={[one.text, agoIn(locale, one.minutesAgo)].filter(Boolean).join(', ')}
                end={
                  <>
                    <Button
                      size="small"
                      onClick={() => {
                        setAsked({ name: one.name, what: 'rollBack' })
                      }}
                    >
                      {t('machines.rollBack')}
                    </Button>
                    <IconButton
                      icon="trash"
                      size="small"
                      label={t('machines.deleteSnapshot', { name: one.name })}
                      onClick={() => {
                        setAsked({ name: one.name, what: 'delete' })
                      }}
                    />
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
          title={t(`machines.snapshotAsk.${asked.what}`, { name, snapshot: asked.name })}
          description={t(`machines.snapshotAskText.${asked.what}`)}
          confirm={t(asked.what === 'delete' ? 'machines.delete' : 'machines.rollBack')}
          {...(asked.what === 'rollBack' && {
            typed: { text: name, label: t('users.typeName', { name }) },
          })}
          onConfirm={() => {
            if (asked.what === 'delete') {
              changeGuest(id, { snapshots: snapshots.filter((one) => one.name !== asked.name) })
            }
            toast.done(
              t(asked.what === 'delete' ? 'machines.snapshotDeleted' : 'machines.rolledBack', {
                name: asked.what === 'delete' ? asked.name : name,
              }),
            )
            setAsked(undefined)
          }}
        />
      )}
    </>
  )
}

function Backups({ guest }: { guest: Guest }) {
  const { t } = useTranslation()
  const { locale, number } = useNumbers()
  const [busy, setBusy] = useState(false)
  const { id, name, backups } = guest
  const backUp = (
    <Button
      icon="save"
      busy={busy}
      onClick={() => {
        setBusy(true)
        window.setTimeout(() => {
          setBusy(false)
          changeGuest(id, (now) => ({
            backups: [
              {
                id: `now-${String(now.backups.length)}`,
                minutesAgo: 0,
                size: Math.max(1, Math.round(now.disk.used * 0.6)),
                place: 'backup',
              },
              ...now.backups,
            ],
          }))
          toast.done(t('machines.backedUp', { name }))
        }, 1800)
      }}
    >
      {t('machines.backUp')}
    </Button>
  )
  if (backups.length === 0) {
    return (
      <EmptyState
        title={t('machines.noBackups')}
        text={t('machines.noBackupsText', { name })}
        action={backUp}
      />
    )
  }
  return (
    <Section title={t('machines.tabs.backups')} count={backups.length} action={backUp}>
      <Table
        label={t('machines.tabs.backups')}
        entries={backups}
        idOf={(backup) => backup.id}
        nameOf={({ minutesAgo }) => agoIn(locale, minutesAgo)}
        columns={[
          {
            id: 'when',
            header: t('machines.when'),
            cell: ({ minutesAgo }) => agoIn(locale, minutesAgo),
            sortBy: ({ minutesAgo }) => minutesAgo,
          },
          { id: 'place', header: t('machines.place'), cell: ({ place }) => place },
          {
            id: 'size',
            header: t('machines.size'),
            align: 'end',
            cell: ({ size }) => `${number(size)} GB`,
            sortBy: ({ size }) => size,
          },
        ]}
      />
    </Section>
  )
}

function Console({ guest }: { guest: Guest }) {
  const { t } = useTranslation()
  if (guest.state !== 'running') {
    return (
      <EmptyState
        title={t('machines.consoleOff', { name: guest.name })}
        text={t('machines.consoleOffText')}
      />
    )
  }
  return (
    <Section title={t('machines.tabs.console')} description={t('machines.consoleText')}>
      <pre className={styles.console} tabIndex={0} aria-label={t('machines.tabs.console')}>
        {`Debian GNU/Linux 13 ${guest.name} tty1\n\n${guest.name} login: `}
        <span className={styles.cursor} />
      </pre>
    </Section>
  )
}

function Hardware({ guest }: { guest: Guest }) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [cores, setCores] = useState<number | null>(guest.cores)
  const [memory, setMemory] = useState<number | null>(guest.memory.total)
  const [waiting, setWaiting] = useState(false)
  const save = () => {
    if (cores === null || memory === null) return
    changeGuest(guest.id, { cores, memory: { ...guest.memory, total: memory } })
    setEditing(false)
    if (guest.state === 'running') setWaiting(true)
    toast.done(t('machines.hardwareSaved', { name: guest.name }))
  }
  return (
    <Section
      title={t('machines.tabs.hardware')}
      {...(waiting && { description: t('machines.needsRestart') })}
      action={
        <Button
          icon="pencil"
          onClick={() => {
            setCores(guest.cores)
            setMemory(guest.memory.total)
            setEditing(true)
          }}
        >
          {t('machines.changeHardware')}
        </Button>
      }
    >
      <Card>
        <Row title={t('home.processor')} value={t('machines.cores', { count: guest.cores })} />
        <Row title={t('home.memory')} value={`${String(guest.memory.total)} GiB`} />
        <Row
          title={t('apps.disk')}
          description="scsi0, tank"
          value={`${String(guest.disk.total)} GB`}
        />
        <Row
          title={t('machines.networkCard')}
          description="net0, vmbr0"
          value={guest.address ?? ''}
        />
      </Card>
      <Sheet
        open={editing}
        onClose={() => {
          setEditing(false)
        }}
        title={t('machines.hardwareOf', { name: guest.name })}
        description={t('machines.hardwareText')}
        actions={
          <>
            <Button
              size="footer"
              onClick={() => {
                setEditing(false)
              }}
            >
              {t('ui.cancel')}
            </Button>
            <Button
              size="footer"
              look="primary"
              disabled={cores === null || memory === null}
              onClick={save}
            >
              {t('machines.save')}
            </Button>
          </>
        }
      >
        <div className={styles.fields}>
          <NumberField
            label={t('machines.coresLabel')}
            value={cores}
            onChange={setCores}
            min={1}
            max={16}
          />
          <NumberField
            label={t('home.memory')}
            unit="GiB"
            value={memory}
            onChange={setMemory}
            min={0.5}
            max={64}
            step={0.5}
          />
        </div>
      </Sheet>
    </Section>
  )
}

const panels = {
  overview: Overview,
  snapshots: Snapshots,
  backups: Backups,
  console: Console,
  hardware: Hardware,
}

export function VmPage() {
  const { t } = useTranslation()
  const { vm } = useParams({ strict: false })
  const guest = useGuests().find(({ id }) => id === vm)
  const [tab, setTab] = useState<(typeof tabs)[number]>('overview')
  const { menuOf, ask, start, dialog } = useGuestMenu()
  const guestName = guest?.name
  const load = guest && Math.round((guest.memory.used / guest.memory.total) * 100)
  useTellHelper(
    guestName === undefined || vm === undefined
      ? undefined
      : {
          name: t('helper.machine', { name: guestName }),
          suggestions: [
            {
              question: t('helper.ask.slow', { name: guestName }),
              answer: [
                { kind: 'tool', text: t('helper.read.machine', { name: guestName }) },
                { kind: 'text', text: t('helper.say.slow', { name: guestName, load }) },
                {
                  kind: 'proposal',
                  id: 'restart',
                  title: t('machines.ask.restart', { name: guestName }),
                  text: t('machines.askText.restart'),
                  button: t('machines.restart'),
                  run: () => {
                    power(vm, 'restart', () => {
                      toast.done(t('machines.done.restart', { name: guestName }))
                    })
                  },
                },
              ],
            },
          ],
        },
  )
  if (!guest) return <NotFoundPage />
  const { id, name, kind, host, state, snapshots, backups } = guest
  const counts = { snapshots: snapshots.length, backups: backups.length }
  const Panel = panels[tab]
  return (
    <>
      <MachinesPanel />
      <Stage
        title={name}
        description={t('machines.where', { kind: t(`machines.kind.${kind}`, { id }), host })}
        actions={
          <>
            <Status
              filled
              tone={state === 'running' ? 'ok' : state === 'stopped' ? 'idle' : 'warn'}
              word={t(`machines.states.${state}`)}
            />
            {state === 'stopped' || state === 'starting' ? (
              <Button
                look="primary"
                icon="play"
                busy={state === 'starting'}
                onClick={() => {
                  start(guest)
                }}
              >
                {t('machines.start')}
              </Button>
            ) : (
              <Button
                icon="power"
                busy={state === 'stopping'}
                onClick={() => {
                  ask(guest, 'shutDown')
                }}
              >
                {t('machines.shutDown')}
              </Button>
            )}
            <Menu
              trigger={
                <IconButton
                  icon="more-horizontal"
                  look="secondary"
                  label={t('ui.actionsFor', { name })}
                />
              }
              groups={menuOf(guest)}
            />
          </>
        }
      >
        <Tabs
          label={name}
          value={tab}
          onChange={setTab}
          tabs={tabs.map((value) => ({
            value,
            label: t(`machines.tabs.${value}`),
            ...(value in counts && { count: counts[value as keyof typeof counts] }),
          }))}
        >
          <TabPanel value={tab}>
            {/* A new machine starts with fresh tabs. */}
            <Panel
              key={id}
              guest={guest}
              onHardware={() => {
                setTab('hardware')
              }}
            />
          </TabPanel>
        </Tabs>
        {dialog}
      </Stage>
    </>
  )
}
