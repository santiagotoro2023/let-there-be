import type { App, HostTask } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { agoIn, minutesSince } from '../../i18n/format'
import { LogView, Sheet, Status, Table, type Tone } from '../../ui'
import { useRead } from '../service'
import { useMachineWords } from './machines'

const tones: Record<HostTask['state'], Tone> = {
  ...{ running: 'warn', done: 'ok', warnings: 'warn', failed: 'bad' },
}

function Log({ app, id, task }: { app: App; id: string; task: HostTask }) {
  const { t } = useTranslation()
  const every = task.state === 'running' ? { every: 2 } : undefined
  const log = useRead<{ lines: string[] }>(app, 'log', { id, task: task.id }, every)
  return (
    <Loaded from={log}>
      {({ lines }) => (
        <LogView
          label={t('machines.log')}
          height={440}
          lines={lines.map((text, place) => ({
            ...{ id: place, text },
            ...(text.startsWith('TASK ERROR') && { tone: 'bad' as const }),
          }))}
        />
      )}
    </Loaded>
  )
}

/** What the host has done, whoever wanted it. The log is there for machines, by their rights. */
export function TaskTable({
  app,
  tasks,
  logOf,
}: {
  app: App
  tasks: readonly HostTask[]
  logOf?: string
}) {
  const { t } = useTranslation()
  const { locale } = useMachineWords()
  const [open, setOpen] = useState<HostTask>()
  return (
    <>
      <Table
        label={t('machines.tabs.tasks')}
        entries={tasks}
        idOf={({ id }) => id}
        nameOf={({ kind }) => kind}
        {...(logOf !== undefined && {
          menu: (task: HostTask) => [
            {
              entries: [
                {
                  ...{ label: t('machines.log'), icon: 'file-text' as const, leads: true },
                  onSelect: () => {
                    setOpen(task)
                  },
                },
              ],
            },
          ],
        })}
        columns={[
          { id: 'kind', header: t('machines.what'), cell: ({ kind }) => kind },
          ...(logOf === undefined
            ? [
                {
                  id: 'thing',
                  header: t('machines.thing'),
                  cell: ({ thing }: HostTask) => thing,
                },
              ]
            : []),
          {
            id: 'state',
            header: t('apps.state'),
            cell: ({ state, problem }) => (
              <Status tone={tones[state]} word={problem ?? t(`machines.taskStates.${state}`)} />
            ),
          },
          {
            id: 'when',
            header: t('machines.when'),
            cell: ({ startedAt }) => agoIn(locale, minutesSince(startedAt)),
          },
          { id: 'user', header: t('machines.who'), cell: ({ user }) => user },
        ]}
      />
      {open && logOf !== undefined && (
        <Sheet
          open
          onClose={() => {
            setOpen(undefined)
          }}
          title={open.kind}
        >
          <Log app={app} id={logOf} task={open} />
        </Sheet>
      )}
    </>
  )
}
