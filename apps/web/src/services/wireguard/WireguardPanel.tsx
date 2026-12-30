import type { App } from '@let-there-be/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { IconButton, PanelCard, Status } from '../../ui'
import { ServicePanel } from '../ServicePanel'
import { useVpn, useVpnWords } from './vpn'
import styles from './wireguard.module.css'

export function WireguardPanel({ app }: { app: App }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { state } = useVpnWords()
  const { data } = useVpn(app)
  return (
    <ServicePanel
      app={app}
      tools={
        <IconButton
          icon="server"
          label={t('vpn.server')}
          onClick={() =>
            void navigate({ to: '/a/$app/$', params: { app: app.id, _splat: 'server' } })
          }
        />
      }
    >
      <PanelCard
        title={t('vpn.devices')}
        link={<Link to="/a/$app" params={{ app: app.id }} activeOptions={{ exact: true }} />}
      />
      <PanelCard
        title={t('vpn.server')}
        {...(data && { second: data.machine })}
        link={<Link to="/a/$app/$" params={{ app: app.id, _splat: 'server' }} />}
      />
      {data?.devices.length === 0 && <p className={styles.nothing}>{t('vpn.none')}</p>}
      {data?.devices.map((device) => {
        const { id, name, person, addresses, isConnected } = device
        return (
          <PanelCard
            key={id}
            title={name || (addresses[0] ?? '')}
            second={person || state(device).word}
            end={isConnected && <Status {...state(device)} />}
            link={
              <Link
                to="/a/$app/$"
                params={{ app: app.id, _splat: `device/${encodeURIComponent(id)}` }}
              />
            }
          />
        )
      })}
    </ServicePanel>
  )
}
