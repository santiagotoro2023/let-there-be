import { NotFoundPage } from '../../pages/errors/ErrorPages'
import type { ServiceProps } from '../registry'
import { CertificatesPage } from './CertificatesPage'
import { FilePage, FilesPage } from './FilesPage'
import { HistoryPage } from './HistoryPage'
import { NginxPanel } from './NginxPanel'
import { PortsPage } from './PortsPage'
import { SitePage } from './SitePage'
import { SitesPage } from './SitesPage'

/** Everything under `/a/<nginx>/`. It begins with the sites. What is behind the first slash is a path of a file. */
export function NginxPages({ app, path }: ServiceProps) {
  const [place = '', ...rest] = path.split('/')
  const what = rest.join('/')
  const page =
    place === '' ? (
      <SitesPage app={app} />
    ) : place === 'site' && what ? (
      <SitePage key={what} app={app} id={what} />
    ) : place === 'certificates' && !what ? (
      <CertificatesPage app={app} />
    ) : place === 'ports' && !what ? (
      <PortsPage app={app} />
    ) : place === 'files' ? (
      what ? (
        <FilePage key={what} app={app} path={`/${what}`} />
      ) : (
        <FilesPage app={app} />
      )
    ) : place === 'history' && !what ? (
      <HistoryPage app={app} />
    ) : undefined
  if (!page) return <NotFoundPage />
  return (
    <>
      <NginxPanel app={app} />
      {page}
    </>
  )
}
