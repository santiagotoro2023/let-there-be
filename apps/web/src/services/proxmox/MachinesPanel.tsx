import type { App, Machine } from '@let-there-be/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon, PanelCard, PanelGroup, SearchField, Status } from '../../ui'
import { ServicePanel } from '../ServicePanel'
import { useBusy, useHosts, useMachines, useMachineWords } from './machines'
import styles from './proxmox.module.css'

export function MachineState({
  machine,
  busy,
  filled,
}: {
  machine: Machine
  busy: string | undefined
  filled?: boolean
}) {
  const { state } = useMachineWords()
  return <Status {...state(machine, busy)} {...(filled && { filled })} />
}

/** The hosts, then the machines on each of them. */
export function MachinesPanel({ app }: { app: App }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { kind } = useMachineWords()
  const { data } = useMachines(app)
  const { data: hosts } = useHosts(app)
  const busy = useBusy(app)
  const [search, setSearch] = useState('')
  const words = search.trim().toLowerCase()
  const found = (data?.machines ?? []).filter(({ id, name, tags }) =>
    [id, name, ...tags].some((text) => text.toLowerCase().includes(words)),
  )
  const nodes = [...new Set(found.map(({ node }) => node))].sort()
  const go = (to: string) => void navigate({ to: '/a/$app/$', params: { app: app.id, _splat: to } })
  return (
    <ServicePanel
      app={app}
      {...(app.actions.includes('machine.make') && {
        action: {
          ...{ label: t('machines.new'), icon: 'plus', keys: ['Alt', 'N'] },
          onSelect: () => {
            go('new')
          },
        },
      })}
    >
      {(data?.machines.length ?? 0) > 0 && (
        <div className={styles.search}>
          <SearchField label={t('machines.search')} value={search} onSearch={setSearch} />
        </div>
      )}
      {/* Whoever may only see some machines has no hosts to look at. */}
      {hosts && !words && (
        <PanelCard
          title={t('hosts.title')}
          lead={<Icon name="server" />}
          end={hosts.nodes.length}
          link={<Link to="/a/$app/$" params={{ app: app.id, _splat: 'hosts' }} />}
        />
      )}
      {hosts && !words && (
        <PanelCard
          title={t('entries.title')}
          lead={<Icon name="sliders" />}
          link={<Link to="/a/$app/$" params={{ app: app.id, _splat: 'admin' }} />}
        />
      )}
      {nodes.map((node) => (
        <PanelGroup key={node} title={node}>
          {found
            .filter((machine) => machine.node === node)
            .sort((one, two) => one.name.localeCompare(two.name))
            .map((machine) => (
              <PanelCard
                key={machine.id}
                title={machine.name}
                second={kind(machine)}
                end={<MachineState machine={machine} busy={busy.get(machine.name)} />}
                link={
                  <Link to="/a/$app/$" params={{ app: app.id, _splat: `machine/${machine.id}` }} />
                }
              />
            ))}
        </PanelGroup>
      ))}
      {data && found.length === 0 && (
        <p className={styles.nothing}>{t(words ? 'ui.noMatch' : 'machines.none')}</p>
      )}
    </ServicePanel>
  )
}
