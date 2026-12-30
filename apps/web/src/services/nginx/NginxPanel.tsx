import type { App } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { PanelCard, Status } from '../../ui'
import { ServicePanel } from '../ServicePanel'
import { useCertificates, useCertificateState } from './certificates'
import styles from './nginx.module.css'
import { leadsTo, siteId, siteTitle, useReplies, useSiteState, useWeb } from './web'

export function NginxPanel({ app }: { app: App }) {
  const { t } = useTranslation()
  const { data } = useWeb(app)
  const state = useSiteState(useReplies(app).data)
  const certificateState = useCertificateState()
  const worst = useCertificates(app).data?.certificates.find((one) => one.isLate || one.problem)
  const to = (place: string) => <Link to="/a/$app/$" params={{ app: app.id, _splat: place }} />
  return (
    <ServicePanel app={app}>
      <PanelCard
        title={t('web.sites')}
        link={<Link to="/a/$app" params={{ app: app.id }} activeOptions={{ exact: true }} />}
      />
      <PanelCard
        title={t('certificates.title')}
        end={worst && <Status {...certificateState(worst)} />}
        link={to('certificates')}
      />
      <PanelCard title={t('web.ports.title')} link={to('ports')} />
      <PanelCard title={t('web.files')} link={to('files')} />
      <PanelCard title={t('web.history')} link={to('history')} />
      {data?.sites.length === 0 && <p className={styles.nothing}>{t('web.none')}</p>}
      {data?.sites.map((site) => {
        const now = state(site)
        return (
          <PanelCard
            key={siteId(site)}
            title={siteTitle(site)}
            second={leadsTo(site)}
            end={now.tone === 'bad' && <Status {...now} />}
            link={to(`site/${siteId(site)}`)}
          />
        )
      })}
    </ServicePanel>
  )
}
