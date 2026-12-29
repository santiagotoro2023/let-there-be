import type { App } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { AppStatus, AppTile, useApps } from '../../app/apps'
import { ListPanel } from '../../app/shell'
import { PanelCard } from '../../ui'

/** The apps that share one place in the rail. With only one there is nothing to choose. */
export function AppsPanel({ app }: { app: App }) {
  const { t } = useTranslation()
  const { apps } = useApps()
  const inside = apps.filter(({ category }) => category === app.category)
  if (inside.length < 2) return null
  return (
    <ListPanel title={t(`category.${app.category}`)}>
      {inside.map((one) => (
        <PanelCard
          key={one.id}
          title={one.name}
          lead={<AppTile app={one} size="small" />}
          end={one.state === 'unreachable' && <AppStatus state={one.state} />}
          link={<Link to="/a/$app" params={{ app: one.id }} />}
        />
      ))}
    </ListPanel>
  )
}
