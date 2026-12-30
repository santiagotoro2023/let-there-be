import type { App, HostField, MachineDetails } from '@let-there-be/shared'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import {
  Button,
  Card,
  Combobox,
  ConfirmDialog,
  Dialog,
  IconButton,
  Menu,
  Notice,
  NumberField,
  Row,
  Section,
  Select,
  toast,
} from '../../ui'
import { actConfirmed, useRead } from '../service'
import { MachineCards } from './Cards'
import { useFieldTitle } from './FieldInput'
import {
  disksIn,
  fieldFor,
  freeKey,
  groupOf,
  placeOf,
  settingGroups,
  shownValue,
  sizeInWords,
  switchValue,
  type Disk,
} from './fields'
import { useHosts, type MachineActions } from './machines'
import styles from './proxmox.module.css'
import { SettingSheet } from './SettingSheet'

interface Props {
  app: App
  machine: MachineDetails
  actions: MachineActions
}
type DiskDeed = 'grow' | 'move' | 'detach' | 'delete'

function DiskDialog({
  app,
  machine,
  actions: { follow },
  disk: { key, storage },
  what,
  onClose,
}: Props & { disk: Disk; what: DiskDeed; onClose: () => void }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { data } = useHosts(app)
  const { id, name, node, kind, digest } = machine
  const [by, setBy] = useState<number | null>(8)
  const [to, setTo] = useState('')
  const needs = kind === 'vm' ? 'images' : 'rootdir'
  const others = (data?.storages ?? []).filter(
    (one) => one.node === node && one.name !== storage && one.content.includes(needs),
  )
  const target = to || (others[0]?.name ?? '')
  const failed = t(`machines.failed.disk.${what}`, { disk: key })
  const done = t(`machines.done.disk.${what}`, { disk: key })
  const run = () => {
    onClose()
    if (what === 'grow' || what === 'move') {
      const input = what === 'grow' ? { id, disk: key, by } : { id, disk: key, storage: target }
      void follow(failed, done, () =>
        actConfirmed(app, { action: `disk.${what}`, object: id }, input),
      )
      return
    }
    void attempt(failed, async () => {
      if (what === 'delete') {
        const deed = { action: 'disk.delete', object: id, typed: name }
        await actConfirmed(app, deed, { id, disk: key })
      } else {
        const input = { id, set: {}, unset: [key], digest }
        await actConfirmed(app, { action: 'machine.change', object: id }, input)
      }
      toast.done(done)
    })
  }
  const shared = {
    ...{ open: true, onClose, title: t(`machines.askDisk.${what}`, { disk: key, name }) },
    description: t(`machines.askDiskText.${what}`),
  }
  if (what === 'detach' || what === 'delete') {
    return (
      <ConfirmDialog
        {...shared}
        confirm={t(`machines.disks.${what}`)}
        destructive={what === 'delete'}
        {...(what === 'delete' && { typed: { text: name, label: t('users.typeName', { name }) } })}
        onConfirm={run}
      />
    )
  }
  const isReady = what === 'grow' ? by !== null : target !== ''
  return (
    <Dialog
      {...shared}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button size="footer" look="primary" disabled={!isReady} onClick={run}>
            {t(`machines.disks.${what}`)}
          </Button>
        </>
      }
    >
      {what === 'grow' ? (
        <NumberField
          label={t('machines.growBy')}
          unit="GiB"
          min={1}
          max={100_000}
          value={by}
          onChange={setBy}
        />
      ) : others.length > 0 ? (
        <Select
          label={t('machines.storage')}
          value={target}
          onChange={setTo}
          options={others.map((one) => ({ value: one.name, label: one.name }))}
        />
      ) : (
        <p className={styles.text}>{t('machines.noOtherStorage')}</p>
      )}
    </Dialog>
  )
}

function Disks(props: Props) {
  const { t } = useTranslation()
  const { machine, actions } = props
  const [asked, setAsked] = useState<{ disk: Disk; what: DiskDeed }>()
  const disks = disksIn(machine.settings)
  const isLocked = machine.lock !== null
  if (disks.length === 0) return null
  const entry = (disk: Disk, what: DiskDeed, icon: 'plus' | 'arrow-right' | 'minus' | 'trash') => ({
    ...{ label: t(`machines.disks.${what}`), icon, leads: true, disabled: isLocked },
    ...(what === 'delete' && { destructive: true }),
    onSelect: () => {
      setAsked({ disk, what })
    },
  })
  return (
    <Section title={t('machines.disksTitle')}>
      <Card>
        {disks.map((disk) => {
          const groups = [
            {
              entries: [
                ...(!disk.unused && actions.can('disk.grow') ? [entry(disk, 'grow', 'plus')] : []),
                ...(!disk.unused && actions.can('disk.move')
                  ? [entry(disk, 'move', 'arrow-right')]
                  : []),
              ],
            },
            {
              entries: [
                ...(!disk.unused && disk.key !== 'rootfs' && actions.can('machine.change')
                  ? [entry(disk, 'detach', 'minus')]
                  : []),
                ...(disk.unused && actions.can('disk.delete')
                  ? [entry(disk, 'delete', 'trash')]
                  : []),
              ],
            },
          ].filter(({ entries }) => entries.length > 0)
          return (
            <Row
              key={disk.key}
              title={disk.key}
              description={[
                t('machines.onStorage', { storage: disk.storage }),
                disk.mount,
                disk.unused && t('machines.unused'),
              ]
                .filter(Boolean)
                .join(', ')}
              // Proxmox does not say how large one is that hangs on nothing.
              value={disk.size && sizeInWords(disk.size)}
              end={
                groups.length > 0 && (
                  <Menu
                    trigger={
                      <IconButton
                        icon="more-horizontal"
                        size="small"
                        label={t('ui.actionsFor', { name: disk.key })}
                      />
                    }
                    groups={groups}
                  />
                )
              }
            />
          )
        })}
      </Card>
      {asked && (
        <DiskDialog
          {...props}
          {...asked}
          onClose={() => {
            setAsked(undefined)
          }}
        />
      )}
    </Section>
  )
}

function AllSettings({
  app,
  machine,
  actions,
  fields,
  disks,
}: Props & { fields: readonly HostField[]; disks: ReactNode }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const title = useFieldTitle()
  const [open, setOpen] = useState<{ field: HostField; key: string }>()
  const { settings, id, digest } = machine
  const mayChange = actions.can('machine.change') && machine.lock === null
  const waiting = settings.filter(({ pending, leaving }) => pending !== null || leaving)
  const missing = fields
    .filter(({ name, many }) => many || !settings.some(({ key }) => key === name))
    .map((field) => ({ field, label: title(field.name) }))
    .sort((one, two) => one.label.localeCompare(two.label))
  const forget = () =>
    attempt(t('machines.failed.forget'), async () => {
      const input = { id, set: {}, unset: [], forget: waiting.map(({ key }) => key), digest }
      await actConfirmed(app, { action: 'machine.change', object: id }, input)
      toast.done(t('machines.forgotten'))
    })
  return (
    <>
      {waiting.length > 0 && (
        <Notice
          title={t('machines.needsRestart')}
          text={waiting.map(({ key }) => title(fieldFor(fields, key)?.name ?? key, key)).join(', ')}
          actions={
            <>
              {mayChange && (
                <Button size="small" onClick={() => void forget()}>
                  {t('machines.forget')}
                </Button>
              )}
              {actions.can('machine.restart') && machine.state === 'running' && (
                <Button
                  size="small"
                  onClick={() => {
                    actions.ask(machine, 'machine.restart')
                  }}
                >
                  {t('machines.do.machine.restart')}
                </Button>
              )}
            </>
          }
        />
      )}
      {disks}
      {mayChange && missing.length > 0 && (
        <Combobox
          label={t('machines.addSetting')}
          help={t('machines.addSettingText')}
          value=""
          options={missing.map(({ field, label }) => ({
            value: field.name,
            label: label === field.name ? label : `${label} (${field.name})`,
          }))}
          onChange={(name) => {
            const field = fields.find((one) => one.name === name)
            if (field) setOpen({ field, key: freeKey(field, settings) })
          }}
        />
      )}
      {settingGroups.map((group) => {
        const rows = settings
          .map((setting) => ({ setting, field: fieldFor(fields, setting.key) }))
          .filter(({ setting, field }) => groupOf(field?.name ?? setting.key) === group)
          .sort(
            (one, two) =>
              placeOf(one.field?.name ?? '') - placeOf(two.field?.name ?? '') ||
              one.setting.key.localeCompare(two.setting.key),
          )
        if (rows.length === 0) return null
        return (
          <Section key={group} title={t(`machines.groups.${group}`)}>
            <Card>
              {rows.map(({ setting: { key, value, pending, leaving }, field }) => {
                const say = (raw: string) =>
                  field?.type === 'switch'
                    ? t(switchValue(raw) ? 'machines.on' : 'machines.off')
                    : shownValue(key, raw)
                const now = value === null ? '' : say(value)
                const next = leaving
                  ? t('machines.leaves')
                  : pending !== null && t('machines.becomes', { value: say(pending) })
                const label = title(field?.name ?? key, key)
                return (
                  <Row
                    key={key}
                    title={label}
                    description={
                      <>
                        <span className={styles.value}>{now}</span>
                        {next && <span className={styles.next}>{next}</span>}
                      </>
                    }
                    {...(mayChange &&
                      field &&
                      field.name !== 'unused' && {
                        onClick: () => {
                          setOpen({ field, key })
                        },
                      })}
                  />
                )
              })}
            </Card>
          </Section>
        )
      })}
      {open && (
        <SettingSheet
          key={open.key}
          app={app}
          machine={machine}
          field={open.field}
          name={open.key}
          onClose={() => {
            setOpen(undefined)
          }}
        />
      )}
    </>
  )
}

/** Everything that can be set on a machine. The host says what there is. */
export function SettingsTab(props: Props) {
  const { app, machine } = props
  const fields = useRead<{ fields: HostField[] }>(app, 'fields', { kind: machine.kind })
  return (
    <Loaded from={fields}>
      {({ fields: all }) => (
        <AllSettings
          {...props}
          fields={all}
          disks={
            <>
              <MachineCards {...props} />
              <Disks {...props} />
            </>
          }
        />
      )}
    </Loaded>
  )
}
