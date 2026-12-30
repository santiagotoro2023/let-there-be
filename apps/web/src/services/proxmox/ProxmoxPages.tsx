import { useNavigate } from '@tanstack/react-router'
import { NotFoundPage } from '../../pages/errors/ErrorPages'
import type { ServiceProps } from '../registry'
import { AdminPages } from './AdminPages'
import { HostsPage } from './HostsPage'
import { MachinePage } from './MachinePage'
import { MachinesPage } from './MachinesPage'
import { MachinesPanel } from './MachinesPanel'
import { NewMachinePage } from './NewMachinePage'

/** Everything under `/a/<proxmox>/`. It begins with all machines. */
export function ProxmoxPages({ app, path }: ServiceProps) {
  const navigate = useNavigate()
  const [place = '', id = '', ...rest] = path.split('/')
  const home = () => void navigate({ to: '/a/$app', params: { app: app.id } })
  const page =
    place === 'admin' ? (
      <AdminPages app={app} path={path.split('/').slice(1)} />
    ) : rest.length > 0 ? undefined : place === '' ? (
      <MachinesPage app={app} />
    ) : place === 'machine' && id ? (
      // The next machine begins with its own first tab.
      <MachinePage key={id} app={app} id={id} onLeave={home} />
    ) : id ? undefined : place === 'hosts' ? (
      <HostsPage app={app} />
    ) : place === 'new' && app.actions.includes('machine.make') ? (
      <NewMachinePage app={app} onDone={home} />
    ) : undefined
  if (!page) return <NotFoundPage />
  return (
    <>
      <MachinesPanel app={app} />
      {page}
    </>
  )
}
