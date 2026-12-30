import { useNavigate } from '@tanstack/react-router'
import { NotFoundPage } from '../../pages/errors/ErrorPages'
import type { ServiceProps } from '../registry'
import { DevicePage } from './DevicePage'
import { DevicesPage } from './DevicesPage'
import { ServerPage } from './ServerPage'
import { WireguardPanel } from './WireguardPanel'

/** Everything under `/a/<wireguard>/`. It begins with the devices. A key of WireGuard can hold a slash. */
export function WireguardPages({ app, path }: ServiceProps) {
  const navigate = useNavigate()
  const [place = '', ...rest] = path.split('/')
  const id = decodeURIComponent(rest.join('/'))
  const page =
    place === '' ? (
      <DevicesPage app={app} />
    ) : place === 'device' && id ? (
      <DevicePage
        key={id}
        app={app}
        id={id}
        onLeave={() => void navigate({ to: '/a/$app', params: { app: app.id } })}
      />
    ) : place === 'server' && !id ? (
      <ServerPage app={app} />
    ) : undefined
  if (!page) return <NotFoundPage />
  return (
    <>
      <WireguardPanel app={app} />
      {page}
    </>
  )
}
