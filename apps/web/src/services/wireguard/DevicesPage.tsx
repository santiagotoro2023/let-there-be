import type { App, VpnDevice, VpnServer } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { Stage } from '../../app/shell'
import { sizeIn } from '../../i18n/format'
import { Button, buttonClass, EmptyState, Notice, Status, Table } from '../../ui'
import { NewDeviceSheet } from './NewDeviceSheet'
import { mayChangeDevices, mayChangeServer, useVpn, useVpnWords } from './vpn'
import { Waiting } from '../Waiting'

function Devices({ app, server }: { app: App; server: VpnServer }) {
  const { t } = useTranslation()
  const { locale, state } = useVpnWords()
  const size = (bytes: number) => (bytes === 0 ? '' : sizeIn(locale, bytes))
  return (
    <Table<VpnDevice>
      label={t('vpn.devices')}
      entries={server.devices}
      idOf={({ id }) => id}
      nameOf={({ name, addresses }) => name || (addresses[0] ?? '')}
      sortedBy={{ id: 'name', desc: false }}
      link={({ id }) => (
        <Link to="/a/$app/$" params={{ app: app.id, _splat: `device/${encodeURIComponent(id)}` }} />
      )}
      columns={[
        {
          ...{ id: 'name', header: t('vpn.device') },
          cell: ({ name, addresses }) => name || (addresses[0] ?? ''),
          sortBy: ({ name }) => name,
        },
        {
          ...{ id: 'person', header: t('vpn.person') },
          cell: ({ person }) => person,
          sortBy: ({ person }) => person,
        },
        {
          ...{ id: 'state', header: t('vpn.contact') },
          cell: (device) => <Status {...state(device)} />,
          sortBy: ({ isConnected, lastSeen }) => (isConnected ? '9' : (lastSeen ?? '')),
        },
        {
          ...{ id: 'reach', header: t('vpn.reach') },
          cell: ({ reach }) => t(`vpn.reaches.${reach.kind}`),
          sortBy: ({ reach }) => reach.kind,
        },
        {
          // From where the person sits: what the server has sent is what they have loaded.
          ...{ id: 'loaded', header: t('vpn.loaded'), align: 'end' },
          cell: ({ sent }) => size(sent),
          sortBy: ({ sent }) => sent,
        },
        {
          ...{ id: 'sent', header: t('vpn.sent'), align: 'end' },
          cell: ({ received }) => size(received),
          sortBy: ({ received }) => received,
        },
      ]}
    />
  )
}

/** Everybody who can come in, and whether they are here. */
export function DevicesPage({ app }: { app: App }) {
  const { t } = useTranslation()
  const vpn = useVpn(app)
  const [adding, setAdding] = useState(false)
  const hasName = Boolean(vpn.data?.endpoint)
  const add = mayChangeDevices(app) && hasName && (
    <Button
      look="primary"
      icon="plus"
      onClick={() => {
        setAdding(true)
      }}
    >
      {t('vpn.new')}
    </Button>
  )
  return (
    <Stage title={app.name} description={t('vpn.text')} actions={add}>
      <Loaded from={vpn}>
        {(server) => (
          <>
            <Waiting app={app} area="server" waiting={server.waiting} />
            {!server.waiting && !hasName && mayChangeServer(app) && (
              <Notice
                title={t('vpn.noName')}
                text={t('vpn.noNameText')}
                actions={
                  <Link
                    to="/guide/wireguard/$step"
                    params={{ step: 'outside' }}
                    search={{ app: app.id }}
                    className={buttonClass({ size: 'small', look: 'primary' })}
                  >
                    {t('vpn.setName')}
                  </Link>
                }
              />
            )}
            {!server.isRunning && (
              <Notice title={t('vpn.notRunning')} text={t('vpn.notRunningText')} />
            )}
            {server.devices.length === 0 ? (
              <EmptyState title={t('vpn.none')} text={t('vpn.noneText')} />
            ) : (
              <Devices app={app} server={server} />
            )}
          </>
        )}
      </Loaded>
      {adding && (
        <NewDeviceSheet
          app={app}
          onClose={() => {
            setAdding(false)
          }}
        />
      )}
    </Stage>
  )
}
