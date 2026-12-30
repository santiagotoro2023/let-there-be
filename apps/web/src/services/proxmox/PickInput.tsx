import type { App, HostChoice, HostChoiceKind, HostList } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Checkbox, Combobox, DateField, SearchField, Select, TextField } from '../../ui'
import { useRead } from '../service'
import { useEntryWords } from './entryWords'
import { useHosts, useMachines, useMachineWords } from './machines'
import { isSamePick, readPicked, type Pick } from './picks'
import styles from './proxmox.module.css'
import { readSchedule, weekdays, writeSchedule, type Schedule } from './schedule'

interface Choosable {
  value: string
  label: string
  hint?: string | undefined
}

const contents = ['images', 'rootdir', 'iso', 'vztmpl', 'import', 'backup', 'snippets']
const severities = ['info', 'notice', 'warning', 'error', 'unknown']
const actions = ['ACCEPT', 'DROP', 'REJECT']

/** What can be chosen, with the words that somebody knows it by. Nothing until it has arrived. */
function useChoosable(
  app: App,
  { from }: Pick,
  { node, type }: { node: string | undefined; type: string | undefined },
): Choosable[] | undefined {
  const { t } = useTranslation()
  const { wordOf } = useEntryWords()
  const { size, kind: kindOf } = useMachineWords()
  // A rule can also say that a whole group of rules counts here.
  const isGroup = from === 'actions' && type === 'group'
  const list = isGroup ? 'rule-groups' : typeof from === 'object' && 'list' in from && from.list
  const asked = typeof from === 'object' && 'ask' in from ? from.ask : undefined
  const entries = useRead<HostList>(
    app,
    'list',
    { kind: list || 'storages', ...(node && { node }) },
    { off: !list },
  )
  const of: HostChoiceKind = asked ?? 'targets'
  const offered = useRead<{ choices: HostChoice[] }>(app, 'choices', { of }, { off: !asked })
  const machines = useMachines(app)
  const hosts = useHosts(app)

  if (list) {
    const only = typeof from === 'object' && 'only' in from ? from.only : undefined
    return entries.data?.entries
      .filter(({ values }) =>
        only === 'empty'
          ? !values.used
          : only === 'cards'
            ? !['bridge', 'OVSBridge'].includes(values.type ?? '')
            : only !== 'backups' || (values.content ?? '').split(',').includes('backup'),
      )
      .map(({ id, values }) => ({
        ...{ value: id, label: id },
        hint:
          only === 'empty'
            ? [values.model, values.size && size(Number(values.size))].filter(Boolean).join(', ')
            : (values.comment ?? undefined),
      }))
  }
  if (asked) {
    const isAlone = hosts.data?.nodes.length === 1
    return offered.data?.choices.map(({ value, name, text, node: on }) => {
      const where =
        asked !== 'usb'
          ? text
          : text
            ? t('entries.picks.socket', { socket: text })
            : t('entries.picks.anySocket')
      return { value, label: name, hint: [!isAlone && on, where].filter(Boolean).join(', ') }
    })
  }
  if (from === 'machines' || from === 'guests') {
    return machines.data?.machines.map((one) => ({
      value: from === 'machines' ? one.id : `${one.kind === 'vm' ? 'vm' : 'ct'}:${one.id}`,
      ...{ label: one.name, hint: kindOf(one) },
    }))
  }
  if (from === 'hosts') return hosts.data?.nodes.map(({ name }) => ({ value: name, label: name }))
  if (from === 'timezones') {
    return ['UTC', ...Intl.supportedValuesOf('timeZone')].map((value) => ({ value, label: value }))
  }
  const fixed = { contents, severities, actions }[from as 'contents']
  const name = { contents: 'content', severities: 'match-severity', actions: 'action' } as const
  return fixed.map((value) => ({ value, label: wordOf(name[from as 'contents'], value) }))
}

interface PickInputProps {
  app: App
  pick: Pick
  label: string
  value: string
  onChange: (value: string) => void
  /** Of which host, for its disks and cards. */
  node?: string | undefined
  /** Of the thing itself, where the choice depends on it. */
  type?: string | undefined
}

export function PickInput(props: PickInputProps) {
  const { app, pick, label, value, onChange, node, type } = props
  const known = useChoosable(app, pick, { node, type }) ?? []
  const picked = pick.between ? readPicked(value, pick.between) : [value].filter(Boolean)
  // What is set stays visible, also if the host no longer has it.
  const lost = picked.filter((one) => !known.some((other) => isSamePick(other.value, one)))
  const all = [...known, ...lost.map((one): Choosable => ({ value: one, label: one }))]
  if (pick.between) {
    return (
      <Several
        {...{ label, all, picked }}
        onChange={(next) => {
          onChange(next.join(pick.between))
        }}
      />
    )
  }
  return (
    <Combobox
      label={label}
      value={value || null}
      options={all.map((one) => ({
        value: one.value,
        label: one.hint ? `${one.label} (${one.hint})` : one.label,
      }))}
      onChange={(next) => {
        onChange(next ?? '')
      }}
    />
  )
}

const manyMeans = 10
function Several({
  label,
  all,
  picked,
  onChange,
}: {
  label: string
  all: readonly Choosable[]
  picked: readonly string[]
  onChange: (picked: string[]) => void
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const isPicked = ({ value }: Choosable) => picked.some((one) => isSamePick(one, value))
  const words = search.trim().toLowerCase()
  const shown = all.filter(({ label: name, hint = '' }) =>
    `${name} ${hint}`.toLowerCase().includes(words),
  )
  return (
    <fieldset className={styles.several}>
      <legend className={styles.legend}>{label}</legend>
      {all.length > manyMeans && (
        <div className={styles.wide}>
          <SearchField
            label={t('entries.picks.search')}
            value={search}
            onSearch={setSearch}
            keys={[]}
          />
        </div>
      )}
      <div className={styles.picks}>
        {shown.map((one) => (
          <Checkbox
            key={one.value}
            label={one.label}
            {...(one.hint && { hint: one.hint })}
            checked={isPicked(one)}
            onChange={(on) => {
              onChange(
                on
                  ? [...picked, one.value]
                  : picked.filter((other) => !isSamePick(other, one.value)),
              )
            }}
          />
        ))}
        {shown.length === 0 && (
          <p className={styles.explain}>{t(words ? 'ui.noMatch' : 'entries.picks.nothing')}</p>
        )}
      </div>
    </fieldset>
  )
}

const hows = ['daily', 'workdays', 'weekly', 'monthly', 'hourly', 'own'] as const
const two = (value: number) => String(value).padStart(2, '0')
const hours = Array.from({ length: 24 }, (_, at) => two(at))
const minutes = Array.from({ length: 12 }, (_, at) => two(at * 5))

/** "Every week, on Saturday, at 02:00", for what Proxmox writes as `sat 02:00`. */
export function ScheduleInput({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const { locale } = useMachineWords()
  const read = readSchedule(value)
  // "My own" stays chosen while somebody types something that we would understand.
  const [isOwn, setOwn] = useState(read.how === 'own')
  const now: Schedule = isOwn ? { how: 'own', text: value } : read
  const put = (next: Schedule) => {
    onChange(writeSchedule(next))
  }
  const time = 'time' in now ? now.time : '02:00'
  const [hour = '', minute = ''] = time.split(':')
  const dayName = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' })
  return (
    <div className={styles.fields}>
      <Select
        label={label}
        value={now.how}
        options={hows.map((how) => ({ value: how, label: t(`entries.picks.how.${how}`) }))}
        onChange={(how) => {
          setOwn(how === 'own')
          if (how === 'own') return
          put(
            how === 'hourly'
              ? { how }
              : how === 'weekly'
                ? { how, day: 'sat', time }
                : { how, time },
          )
        }}
      />
      {now.how === 'own' && (
        <TextField
          label={t('entries.picks.ownSchedule')}
          help={t('entries.picks.ownScheduleHelp')}
          code
          value={value}
          onChange={({ target }) => {
            onChange(target.value)
          }}
        />
      )}
      {'time' in now && (
        <div className={now.how === 'weekly' ? styles.trio : styles.pair}>
          {now.how === 'weekly' && (
            <Select
              label={t('entries.picks.day')}
              value={now.day}
              // The first of January 2024 was a Monday.
              options={weekdays.map((day, at) => ({
                value: day,
                label: dayName.format(Date.UTC(2024, 0, 1 + at)),
              }))}
              onChange={(day) => {
                put({ ...now, day })
              }}
            />
          )}
          <Select
            label={t('entries.picks.hour')}
            value={hour}
            options={hours.map((one) => ({ value: one, label: one }))}
            onChange={(next) => {
              put({ ...now, time: `${next}:${minute}` })
            }}
          />
          <Select
            label={t('entries.picks.minute')}
            value={minute}
            options={[...new Set([...minutes, minute])]
              .sort()
              .map((one) => ({ value: one, label: one }))}
            onChange={(next) => {
              put({ ...now, time: `${hour}:${next}` })
            }}
          />
        </div>
      )}
    </div>
  )
}

const dayOf = (at: Date) =>
  [String(at.getFullYear()), two(at.getMonth() + 1), two(at.getDate())].join('-')
/** Until the last second of the day that somebody has chosen. */
const endOf = (day: string) => {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  return Math.floor(new Date(year, month - 1, date, 23, 59, 59).getTime() / 1000)
}

/** A moment that Proxmox keeps in seconds since 1970. Nothing, or 0: for good. */
export function UntilInput({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const isLimited = Number(value) > 0
  return (
    <div className={styles.pair}>
      <Select
        label={label}
        value={isLimited ? 'day' : 'ever'}
        options={[
          { value: 'ever', label: t('entries.picks.ever') },
          { value: 'day', label: t('entries.picks.untilDay') },
        ]}
        onChange={(next) => {
          const inAYear = new Date()
          inAYear.setFullYear(inAYear.getFullYear() + 1)
          onChange(next === 'ever' ? '0' : String(endOf(dayOf(inAYear))))
        }}
      />
      {isLimited && (
        <DateField
          label={t('entries.picks.lastDay')}
          value={dayOf(new Date(Number(value) * 1000))}
          onSave={(day) => {
            onChange(String(endOf(day)))
          }}
        />
      )}
    </div>
  )
}
