import type { App, HostsOverview, Machine, MachineDetails, Task } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { durationIn, useLocale } from '../../i18n/format'
import { useServer } from '../../server/queries'
import { toast, type MenuGroups, type Tone } from '../../ui'
import { act, actConfirmed, finished, useRead } from '../service'

export const useMachines = (app: App) =>
  useRead<{ machines: Machine[] }>(app, 'machines', {}, { every: 10 })
export const useMachine = (app: App, id: string) =>
  useRead<MachineDetails>(app, 'machine', { id }, { every: 10 })
export const useHosts = (app: App) => useRead<HostsOverview>(app, 'hosts', {}, { every: 30 })

/** What is being done with machines at the moment, by their names. */
export function useBusy(app: App): ReadonlyMap<string, string> {
  const { data } = useServer<{ tasks: Task[] }>('/tasks')
  const prefix = `${app.connector}.`
  return new Map(
    (data?.tasks ?? [])
      .filter(
        (task) => task.app === app.id && ['running', 'waiting', 'undoing'].includes(task.state),
      )
      .map(({ thing, kind }) => [thing, kind.slice(prefix.length)]),
  )
}

const tones: Record<Machine['state'], Tone> = {
  ...{ running: 'ok', stopped: 'idle', paused: 'warn', suspended: 'idle', unknown: 'bad' },
}
/** These say more than the state before or after them. */
const passing = ['machine.start', 'machine.shutdown', 'machine.stop', 'machine.restart'] as const

export function useMachineWords() {
  const { t } = useTranslation()
  const locale = useLocale()
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 })
  /** Memory and the disks of machines, in the units that Proxmox takes. */
  const size = (bytes: number): string => {
    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB']
    const step = bytes < 1 ? 0 : Math.min(units.length - 1, Math.floor(Math.log2(bytes) / 10))
    return `${number.format(bytes / 1024 ** step)}\u00a0${units[step] ?? ''}`
  }
  return {
    ...{ locale, size },
    percent: (value: number) => percent.format(value),
    amount: ({ used, total }: { used: number | null; total: number }) =>
      used === null ? size(total) : t('machines.of', { used: size(used), total: size(total) }),
    kind: ({ kind, id }: Pick<Machine, 'kind' | 'id'>) => t(`machines.kind.${kind}`, { id }),
    uptime: (seconds: number) => durationIn(locale, seconds / 60),
    state: ({ state, template }: Machine, busy?: string): { tone: Tone; word: string } => {
      const now = passing.find((one) => one === busy)
      if (now) return { tone: 'warn', word: t(`machines.passing.${now}`) }
      if (template) return { tone: 'idle', word: t('machines.template') }
      return { tone: tones[state], word: t(`machines.states.${state}`) }
    },
  }
}

/** What somebody is asked before it is done. */
export const questions = [
  ...['machine.shutdown', 'machine.restart', 'machine.stop', 'machine.reset'],
  ...['machine.pause', 'machine.suspend', 'machine.template', 'machine.delete'],
] as const
export type Question =
  | 'machine.shutdown'
  | 'machine.restart'
  | 'machine.stop'
  | 'machine.reset'
  | 'machine.pause'
  | 'machine.suspend'
  | 'machine.template'
  | 'machine.delete'
/** Those with a form of their own. */
export type Form = 'snapshot' | 'clone' | 'move'

/** What can be done with a machine, wherever it is shown. */
export function useMachineActions(app: App) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const [asked, setAsked] = useState<{ machine: Machine; what: Question }>()
  const [form, setForm] = useState<{ machine: Machine; what: Form }>()
  const can = (action: string) => app.actions.includes(action)

  /** Waits until it is over. Whoever leaves the page finds it among the tasks. */
  const follow = (title: string, done: string, begin: () => Promise<string | undefined>) =>
    attempt(title, async () => {
      const task = await begin()
      if (task) await finished(task)
      toast.done(done)
    })

  const start = ({ id, name }: Machine) =>
    follow(t('machines.failed.start', { name }), t('machines.done.start', { name }), () =>
      act(app, 'machine.start', { id }),
    )
  const resume = ({ id, name }: Machine) =>
    follow(t('machines.failed.start', { name }), t('machines.done.resume', { name }), () =>
      act(app, 'machine.resume', { id }),
    )
  const backUp = ({ id, name }: Machine) =>
    follow(t('machines.failed.backUp', { name }), t('machines.done.backUp', { name }), () =>
      act(app, 'backup.make', { id }),
    )
  /** What somebody has said yes to. */
  const run = (
    { machine: { id, name }, what }: { machine: Machine; what: Question },
    typed?: string,
  ) =>
    follow(t(`machines.failed.${what}`, { name }), t(`machines.done.${what}`, { name }), () =>
      actConfirmed(app, { action: what, object: id, ...(typed && { typed }) }, { id }),
    )

  const ask = (machine: Machine, what: Question) => {
    setAsked({ machine, what })
  }
  const menuOf = (machine: Machine): MenuGroups => {
    const { state, kind, template, lock, own } = machine
    const isOn = state === 'running'
    const isOff = state === 'stopped' || state === 'suspended'
    const question = (what: Question, icon: 'power' | 'reload' | 'pause' | 'stop' | 'copy') => ({
      ...{ label: t(`machines.do.${what}`), icon, leads: true, disabled: lock !== null },
      onSelect: () => {
        ask(machine, what)
      },
    })
    const opens = (what: Form, label: string, icon: 'save' | 'copy' | 'arrow-right') => ({
      ...{ label, icon, leads: true, disabled: lock !== null && lock !== 'suspended' },
      onSelect: () => {
        setForm({ machine, what })
      },
    })
    return [
      {
        entries: [
          ...(isOff && !template && can('machine.start')
            ? [
                {
                  ...{ label: t('machines.do.start'), icon: 'play' as const },
                  onSelect: () => void start(machine),
                },
              ]
            : []),
          ...(state === 'paused' && can('machine.resume')
            ? [
                {
                  ...{ label: t('machines.do.resume'), icon: 'play' as const },
                  onSelect: () => void resume(machine),
                },
              ]
            : []),
          ...(isOn && can('machine.shutdown') ? [question('machine.shutdown', 'power')] : []),
          ...(isOn && can('machine.restart') ? [question('machine.restart', 'reload')] : []),
          ...(isOn && kind === 'vm' && can('machine.pause')
            ? [question('machine.pause', 'pause')]
            : []),
          ...(isOn && kind === 'vm' && can('machine.suspend')
            ? [question('machine.suspend', 'archive' as 'pause')]
            : []),
        ],
      },
      {
        entries: [
          ...(!template && can('snapshot.make')
            ? [opens('snapshot', t('machines.takeSnapshot'), 'save')]
            : []),
          ...(can('backup.make')
            ? [
                {
                  ...{ label: t('machines.backUp'), icon: 'archive' as const },
                  onSelect: () => void backUp(machine),
                },
              ]
            : []),
          ...(can('machine.clone') ? [opens('clone', t('machines.do.clone'), 'copy')] : []),
          ...(can('machine.move') ? [opens('move', t('machines.do.move'), 'arrow-right')] : []),
          ...(isOff && !template && can('machine.template')
            ? [question('machine.template', 'copy')]
            : []),
        ],
      },
      {
        entries: [
          ...(!isOff && kind === 'vm' && can('machine.reset')
            ? [{ ...question('machine.reset', 'reload'), destructive: true }]
            : []),
          ...(!isOff && can('machine.stop')
            ? [{ ...question('machine.stop', 'stop'), destructive: true, disabled: false }]
            : []),
          ...(isOff && !own && can('machine.delete')
            ? [
                {
                  ...{ ...question('machine.delete', 'stop'), icon: 'trash' as const },
                  destructive: true,
                },
              ]
            : []),
        ],
      },
    ].filter(({ entries }) => entries.length > 0)
  }

  return {
    ...{ can, follow, start, resume, backUp, run, ask, menuOf, asked, form },
    openForm: (machine: Machine, what: Form) => {
      setForm({ machine, what })
    },
    answered: () => {
      setAsked(undefined)
      setForm(undefined)
    },
  }
}
export type MachineActions = ReturnType<typeof useMachineActions>
