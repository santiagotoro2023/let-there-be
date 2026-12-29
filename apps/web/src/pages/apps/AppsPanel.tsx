import type { App } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { AppStatus, AppTile } from '../../app/apps'
import { ListPanel } from '../../app/shell'
import { useSidebar } from '../../app/sidebar/useSidebar'
import { PanelCard } from '../../ui'

/** The apps that share one place in the rail. With only one there is nothing to choose. */
export function AppsPanel({ app }: { app: App }) {
  const { groups } = useSidebar()
  const group = groups.find(({ apps }) => apps.some(({ id }) => id === app.id))
  if (!group || group.apps.length < 2) return null
  return (
    <ListPanel title={group.word}>
      {group.apps.map((one) => (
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
