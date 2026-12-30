import type { App, Machine } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { Button, ConfirmDialog, toast } from '../../ui'
import { act, actConfirmed, finished } from '../service'
import type { MachineActions } from './machines'

const isOff = ({ state }: Machine) => state === 'stopped' || state === 'suspended'
const deeds = {
  start: (one: Machine) => isOff(one) && !one.template && (!one.lock || one.lock === 'suspended'),
  // What is protected wants its name typed, so it is shut down by itself.
  shutdown: (one: Machine) => one.state === 'running' && !one.lock && !one.protected && !one.own,
  backUp: (one: Machine) => !one.lock,
}
type What = keyof typeof deeds

/** What is done with several machines at once. It stands where the button for a new one was. */
export function Together({
  app,
  chosen,
  actions,
  onDone,
}: {
  app: App
  chosen: readonly Machine[]
  actions: MachineActions
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const [asked, setAsked] = useState(false)
  const fitting = (what: What) => chosen.filter(deeds[what])
  const run = async (what: What, begin: (one: Machine) => Promise<string | undefined>) => {
    const all = fitting(what)
    onDone()
    // One after the other, because a new confirmation ends the one before. Then they run together.
    const begun: (() => Promise<void>)[] = []
    for (const one of all) {
      try {
        const task = await begin(one)
        begun.push(() => (task ? finished(task) : Promise.resolve()))
      } catch (error) {
        begun.push(() => {
          throw error
        })
      }
    }
    const ends = await Promise.allSettled(begun.map(async (wait) => wait()))
    const failed = ends.flatMap((end, at) =>
      end.status === 'rejected'
        ? [{ name: all[at]?.name ?? '', reason: end.reason as unknown }]
        : [],
    )
    const count = all.length - failed.length
    if (count > 0) toast.done(t(`machines.together.done.${what}`, { count }))
    for (const { name, reason } of failed) {
      const title = what === 'shutdown' ? 'machine.shutdown' : what
      await attempt(t(`machines.failed.${title}`, { name }), () => {
        throw reason
      })
    }
  }
  const off = fitting('shutdown')
  const left = chosen.filter((one) => one.state === 'running' && (one.protected || one.own))
  return (
    <>
      <Button onClick={onDone}>{t('machines.together.none', { count: chosen.length })}</Button>
      {actions.can('backup.make') && (
        <Button
          icon="archive"
          disabled={fitting('backUp').length === 0}
          onClick={() => void run('backUp', ({ id }) => act(app, 'backup.make', { id }))}
        >
          {t('machines.backUp')}
        </Button>
      )}
      {actions.can('machine.shutdown') && (
        <Button
          icon="power"
          disabled={off.length === 0}
          onClick={() => {
            setAsked(true)
          }}
        >
          {t('machines.do.machine.shutdown')}
        </Button>
      )}
      {actions.can('machine.start') && (
        <Button
          look="primary"
          icon="play"
          disabled={fitting('start').length === 0}
          onClick={() => void run('start', ({ id }) => act(app, 'machine.start', { id }))}
        >
          {t('machines.do.start')}
        </Button>
      )}
      {asked && (
        <ConfirmDialog
          open
          onClose={() => {
            setAsked(false)
          }}
          title={t('machines.together.ask', { count: off.length })}
          description={[
            t('machines.together.askText', { names: off.map(({ name }) => name).join(', ') }),
            left.length > 0 &&
              t('machines.together.left', { names: left.map(({ name }) => name).join(', ') }),
          ]
            .filter(Boolean)
            .join(' ')}
          confirm={t('machines.do.machine.shutdown')}
          onConfirm={() => {
            setAsked(false)
            void run('shutdown', ({ id }) =>
              actConfirmed(app, { action: 'machine.shutdown', object: id }, { id }),
            )
          }}
        />
      )}
    </>
  )
}
