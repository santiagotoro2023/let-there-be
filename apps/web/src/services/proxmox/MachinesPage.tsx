import type { App } from '@let-there-be/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useList } from '../../app/lists'
import { Stage } from '../../app/shell'
import { Button, EmptyState, Table } from '../../ui'
import { useBusy, useMachineActions, useMachines, useMachineWords } from './machines'
import { MachineQuestions } from './MachineQuestions'
import { MachineState } from './MachinesPanel'
import { Together } from './Together'

/** All machines in one table. */
export function MachinesPage({ app }: { app: App }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const machines = useMachines(app)
  const busy = useBusy(app)
  const { amount, kind, percent, state, uptime } = useMachineWords()
  const actions = useMachineActions(app)
  const { arrangement } = useList('machines')
  const all = machines.data?.machines ?? []
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const chosen = all.filter(({ id }) => picked.has(id))
  const maySeveral = ['machine.start', 'machine.shutdown', 'backup.make'].some(actions.can)
  const make = actions.can('machine.make') && (
    <Button
      look="primary"
      icon="plus"
      onClick={() => void navigate({ to: '/a/$app/$', params: { app: app.id, _splat: 'new' } })}
    >
      {t('machines.new')}
    </Button>
  )
  return (
    <Stage
      title={t('machines.title')}
      {...(all.length > 0 && {
        description: t('machines.count', {
          running: all.filter((one) => one.state === 'running').length,
          total: all.length,
        }),
        actions:
          chosen.length > 0 ? (
            <Together
              app={app}
              chosen={chosen}
              actions={actions}
              onDone={() => {
                setPicked(new Set())
              }}
            />
          ) : (
            make
          ),
      })}
      width="full"
    >
      <Loaded from={machines}>
        {() =>
          all.length === 0 ? (
            <EmptyState title={t('machines.none')} text={t('machines.noneText')} action={make} />
          ) : (
            <Table
              label={t('machines.title')}
              entries={all}
              idOf={({ id }) => id}
              nameOf={({ name }) => name}
              sortedBy={{ id: 'name', desc: false }}
              arrangement={arrangement}
              link={({ id }) => (
                <Link to="/a/$app/$" params={{ app: app.id, _splat: `machine/${id}` }} />
              )}
              menu={actions.menuOf}
              {...(maySeveral && { selection: { chosen: picked, onChange: setPicked } })}
              columns={[
                {
                  id: 'name',
                  header: t('machines.name'),
                  cell: ({ name }) => name,
                  sortBy: ({ name }) => name,
                },
                {
                  id: 'state',
                  header: t('apps.state'),
                  cell: (one) => <MachineState machine={one} busy={busy.get(one.name)} />,
                  sortBy: (one) => state(one).word,
                },
                {
                  id: 'kind',
                  header: t('machines.kindLabel'),
                  cell: kind,
                  sortBy: ({ id }) => Number(id),
                },
                {
                  id: 'host',
                  // With one host it says the same in every line.
                  extra: new Set(all.map(({ node }) => node)).size < 2,
                  header: t('hosts.host'),
                  cell: ({ node }) => node,
                  sortBy: ({ node }) => node,
                },
                {
                  id: 'processor',
                  header: t('machines.processor'),
                  align: 'end',
                  cell: (one) =>
                    one.state === 'running' ? percent(one.processor) : t('ui.notMeasured'),
                  sortBy: ({ processor }) => processor,
                },
                {
                  id: 'memory',
                  header: t('machines.memory'),
                  align: 'end',
                  cell: ({ memory, state: now }) =>
                    amount(now === 'stopped' ? { ...memory, used: null } : memory),
                  sortBy: ({ memory }) => memory.used ?? 0,
                },
                {
                  id: 'disk',
                  header: t('machines.disk'),
                  align: 'end',
                  cell: ({ disk }) => amount(disk),
                  sortBy: ({ disk }) => disk.total,
                },
                {
                  id: 'uptime',
                  extra: true,
                  header: t('machines.uptime'),
                  cell: (one) => (one.uptime > 0 ? uptime(one.uptime) : t('ui.notMeasured')),
                  sortBy: (one) => one.uptime,
                },
                {
                  id: 'cores',
                  extra: true,
                  header: t('machines.coresLabel'),
                  align: 'end',
                  cell: ({ cores }) => cores,
                  sortBy: ({ cores }) => cores,
                },
                {
                  id: 'tags',
                  extra: true,
                  header: t('machines.tags'),
                  cell: ({ tags }) => tags.join(', '),
                  sortBy: ({ tags }) => tags.join(', '),
                },
              ]}
            />
          )
        }
      </Loaded>
      <MachineQuestions app={app} actions={actions} />
    </Stage>
  )
}
