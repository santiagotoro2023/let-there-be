import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ListPanel } from '../../app/shell'
import { useSites, type Site } from '../../sample/sites'
import { PanelCard, SearchField, Status } from '../../ui'
import { AppTools } from '../AppTools'
import { SiteSheet } from './SiteSheet'
import { useOneChange } from './useOneChange'
import styles from './nginx.module.css'

export function SiteState({ site }: { site: Site }) {
  const { t } = useTranslation()
  if (!site.enabled) return <Status tone="idle" word={t('sites.states.off')} />
  if (site.certificate < 21) return <Status tone="warn" word={t('sites.states.certificate')} />
  return <Status tone="ok" word={t('sites.states.answers')} />
}

export function SitesPanel() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const sites = useSites()
  const begin = useOneChange()
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const words = search.trim().toLowerCase()
  const found = sites
    .filter(({ id, host }) => `${id} ${host}`.includes(words))
    .toSorted((one, other) => one.id.localeCompare(other.id))
  return (
    <>
      <ListPanel
        title={t('category.sites')}
        tools={<AppTools id="nginx" />}
        action={{
          label: t('sites.add'),
          icon: 'plus',
          keys: ['Alt', 'N'],
          onSelect: () => {
            begin(() => {
              setAdding(true)
            })
          },
        }}
      >
        <div className={styles.search}>
          <SearchField label={t('sites.search')} value={search} onSearch={setSearch} />
        </div>
        {found.map((site) => (
          <PanelCard
            key={site.id}
            title={site.id}
            second={`${site.host}:${String(site.port)}`}
            end={<SiteState site={site} />}
            link={<Link to="/a/$app/site/$site" params={{ app: 'nginx', site: site.id }} />}
          />
        ))}
        {found.length === 0 && <p className={styles.nothing}>{t('ui.noMatch')}</p>}
      </ListPanel>
      {adding && (
        <SiteSheet
          onClose={() => {
            setAdding(false)
          }}
          onProposed={() => void navigate({ to: '/a/$app/change', params: { app: 'nginx' } })}
        />
      )}
    </>
  )
}
