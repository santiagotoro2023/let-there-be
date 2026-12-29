import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ListPanel } from '../../app/shell'
import { hosts, useGuests, type Guest } from '../../sample/lab'
import { Icon, PanelCard, PanelGroup, SearchField, Status } from '../../ui'
import { AppTools } from '../AppTools'
import styles from './proxmox.module.css'

const tones = { running: 'ok', stopped: 'idle', starting: 'warn', stopping: 'warn' } as const

export function GuestState({ guest }: { guest: Guest }) {
  const { t } = useTranslation()
  return <Status tone={tones[guest.state]} word={t(`machines.states.${guest.state}`)} />
}

/** Left side of everything in the group Machines: the lab's own pages, then the machines per host. */
export function MachinesPanel() {
  const { t } = useTranslation()
  const guests = useGuests()
  const [search, setSearch] = useState('')
  const words = search.trim().toLowerCase()
  const found = guests.filter(({ id, name, tags }) =>
    [id, name, ...tags].some((text) => text.toLowerCase().includes(words)),
  )
  return (
    <ListPanel title={t('category.machines')} tools={<AppTools id="proxmox" />}>
      <div className={styles.search}>
        <SearchField label={t('machines.search')} value={search} onSearch={setSearch} />
      </div>
      {!words && (
        <PanelGroup title={t('machines.lab')}>
          <PanelCard
            title={t('hosts.title')}
            lead={<Icon name="server" />}
            end={hosts.length}
            link={<Link to="/lab/hosts" />}
          />
          <PanelCard
            title={t('map.title')}
            lead={<Icon name="shapes" />}
            link={<Link to="/lab/map" />}
          />
        </PanelGroup>
      )}
      {hosts.map((host) => {
        const inside = found.filter((guest) => guest.host === host.id)
        if (inside.length === 0) return null
        return (
          <PanelGroup key={host.id} title={host.id}>
            {inside.map((guest) => (
              <PanelCard
                key={guest.id}
                title={guest.name}
                second={t(`machines.kind.${guest.kind}`, { id: guest.id })}
                end={<GuestState guest={guest} />}
                link={<Link to="/a/$app/vm/$vm" params={{ app: 'proxmox', vm: guest.id }} />}
              />
            ))}
          </PanelGroup>
        )
      })}
      {found.length === 0 && <p className={styles.nothing}>{t('ui.noMatch')}</p>}
    </ListPanel>
  )
}
