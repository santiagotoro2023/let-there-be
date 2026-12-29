import { useTranslation } from 'react-i18next'
import { icons, type IconName } from '../../ui/icons'
import { useApps } from '../apps'
import type { Category } from '../categories'
import { usePreferences } from '../preferences'
import { allGroups, sidebarOf, type SidebarGroup } from './arrange'

const iconOf = (name: string): IconName => (name in icons ? (name as IconName) : 'folder')

/** The sidebar of this person, in words and icons. */
export function useSidebar() {
  const { t } = useTranslation()
  const { apps } = useApps()
  const now = usePreferences()
  type Shown = (typeof apps)[number]
  /** A name of its own, or the app's word for it. */
  const wordOf = ({ id, name }: Pick<SidebarGroup<Shown>, 'id' | 'name'>): string =>
    name ?? t(`category.${id as Category}`)
  const groups = allGroups(apps, now).map((group) => ({
    ...group,
    icon: iconOf(group.icon),
    word: wordOf(group),
  }))
  return {
    /** All of them, also what does not show. */
    groups,
    groupById: (id: string) => groups.find((group) => group.id === id),
    entries: sidebarOf(apps, now).map((entry) =>
      entry.kind === 'pin'
        ? entry
        : {
            ...entry,
            icon: iconOf(entry.icon),
            word: wordOf(entry),
            // With one app in it, the group is that app. Unless somebody has named the group.
            label:
              entry.name ?? (entry.apps.length > 1 ? wordOf(entry) : (entry.apps[0]?.name ?? '')),
          },
    ),
  }
}
