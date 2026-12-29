import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { useSites } from '../../sample/sites'
import { Table } from '../../ui'
import { SitesPanel, SiteState } from './SitesPanel'

export function SitesPage() {
  const { t } = useTranslation()
  const sites = useSites()
  const next = Math.min(...sites.map(({ certificate }) => certificate))
  return (
    <>
      <SitesPanel />
      <Stage
        title={t('category.sites')}
        description={t('sites.headline', { count: sites.length, days: next })}
      >
        <Table
          label={t('category.sites')}
          entries={sites}
          idOf={({ id }) => id}
          nameOf={({ id }) => id}
          sortedBy={{ id: 'name', desc: false }}
          link={({ id }) => <Link to="/a/$app/site/$site" params={{ app: 'nginx', site: id }} />}
          columns={[
            { id: 'name', header: t('sites.name'), cell: ({ id }) => id, sortBy: ({ id }) => id },
            {
              id: 'target',
              header: t('sites.target'),
              cell: ({ scheme, host, port }) => `${scheme}://${host}:${String(port)}`,
              sortBy: ({ host }) => host,
            },
            {
              id: 'certificate',
              header: t('appSettings.certificate'),
              cell: ({ certificate }) => t('sites.daysLeft', { count: certificate }),
              sortBy: ({ certificate }) => certificate,
            },
            { id: 'state', header: t('apps.state'), cell: (site) => <SiteState site={site} /> },
          ]}
        />
      </Stage>
    </>
  )
}
