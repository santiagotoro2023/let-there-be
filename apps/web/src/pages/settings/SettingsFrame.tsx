import { Link, Navigate, useParams } from '@tanstack/react-router'
import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { ListPanel } from '../../app/shell'
import { useViewer } from '../../app/session'
import { Icon, PanelCard, PanelGroup } from '../../ui'
import { NotFoundPage } from '../errors/ErrorPages'
import { AboutPage } from './AboutPage'
import { AccountPage } from './AccountPage'
import { AlertsSettingsPage } from './AlertsSettingsPage'
import { AppearancePage } from './AppearancePage'
import { BackupPage } from './BackupPage'
import { DefaultsPage } from './DefaultsPage'
import { HelperPage } from './HelperPage'
import { NetworksPage } from './NetworksPage'
import { ProvidersPage } from './ProvidersPage'
import { quietPages, settingsGroups, settingsIcons, type SettingsPage } from './pages'
import { GroupsPage, RolesPage } from './RolesPage'
import { ShortcutsPage } from './ShortcutsPage'
import { SidebarPage } from './SidebarPage'
import { UpdatePage } from './UpdatePage'
import { UserPage } from './UserPage'
import { UsersPage } from './UsersPage'
import { WordsPage } from './WordsPage'

const pages: Record<SettingsPage, ComponentType> = {
  account: AccountPage,
  appearance: AppearancePage,
  sidebar: SidebarPage,
  shortcuts: ShortcutsPage,
  'my-alerts': AlertsSettingsPage,
  words: WordsPage,
  users: UsersPage,
  groups: GroupsPage,
  roles: RolesPage,
  providers: ProvidersPage,
  networks: NetworksPage,
  defaults: DefaultsPage,
  helper: HelperPage,
  backup: BackupPage,
  update: UpdatePage,
  about: AboutPage,
}

function SettingsPanel() {
  const { t } = useTranslation()
  const { admin } = useViewer()
  return (
    <ListPanel title={t('settings.title')}>
      {settingsGroups
        .filter(({ id }) => id === 'you' || admin)
        .map(({ id, pages: inside }) => (
          <PanelGroup key={id} title={t(`settings.groups.${id}`)}>
            {inside.map((page) => (
              <PanelCard
                key={page}
                title={t(`settings.pages.${page}`)}
                lead={<Icon name={settingsIcons[page]} />}
                link={<Link to="/settings/$page" params={{ page }} />}
              />
            ))}
          </PanelGroup>
        ))}
    </ListPanel>
  )
}

export function SettingsStart() {
  return <Navigate to="/settings/$page" params={{ page: 'account' }} replace />
}

export function SettingsFrame() {
  const { page } = useParams({ from: '/app/settings/$page' })
  const { admin } = useViewer()
  const known = settingsGroups.find(({ pages: inside }) => inside.some((one) => one === page))
  // Whoever may not see a page gets the same answer as for one that does not exist.
  const isQuiet = quietPages.some((one) => one === page)
  if (!isQuiet && (!known || (known.id !== 'you' && !admin))) return <NotFoundPage />
  const Page = pages[page as SettingsPage]
  return (
    <>
      <SettingsPanel />
      <Page />
    </>
  )
}

export function UserFrame() {
  const { admin } = useViewer()
  if (!admin) return <NotFoundPage />
  return (
    <>
      <SettingsPanel />
      <UserPage />
    </>
  )
}
