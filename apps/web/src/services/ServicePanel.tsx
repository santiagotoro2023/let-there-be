import type { App } from '@let-there-be/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AppStatus, AppTile } from '../app/apps'
import { useViewer } from '../app/session'
import { ListPanel } from '../app/shell'
import type { ListPanelProps } from '../app/shell/ListPanel'
import { useSidebar } from '../app/sidebar/useSidebar'
import { IconButton, PanelCard, PanelGroup } from '../ui'

/** The list panel of an app with pages of its own. Below: the others in the same place of the rail. */
export function ServicePanel({
  app,
  action,
  tools,
  children,
}: {
  app: App
  /** Beside the button for the settings, which only admins have. One more fits. */
  tools?: ReactNode
  action?: ListPanelProps['action']
  children: ReactNode
}) {
  const { t } = useTranslation()
  const { admin } = useViewer()
  const navigate = useNavigate()
  const { groups } = useSidebar()
  const group = groups.find(({ apps }) => apps.some(({ id }) => id === app.id))
  const others = group?.apps.filter(({ id }) => id !== app.id) ?? []
  return (
    <ListPanel
      title={app.name}
      tools={
        <>
          {tools}
          {admin && (
            <IconButton
              icon="sliders"
              label={t('apps.settingsOf', { name: app.name })}
              onClick={() => void navigate({ to: '/a/$app/settings', params: { app: app.id } })}
            />
          )}
        </>
      }
      {...(action && { action })}
    >
      {children}
      {group && others.length > 0 && (
        <PanelGroup title={group.word}>
          {others.map((one) => (
            <PanelCard
              key={one.id}
              title={one.name}
              lead={<AppTile app={one} size="small" />}
              end={one.state === 'unreachable' && <AppStatus state={one.state} />}
              link={<Link to="/a/$app" params={{ app: one.id }} />}
            />
          ))}
        </PanelGroup>
      )}
    </ListPanel>
  )
}
