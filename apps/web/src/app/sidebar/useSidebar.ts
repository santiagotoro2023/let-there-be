import { useTranslation } from 'react-i18next'
import { icons, type IconName } from '../../ui/icons'
import { useApps } from '../apps'
import type { Category } from '../categories'
import { usePages, type Page } from '../pages'
import { usePreferences } from '../preferences'
import { allGroups, sidebarOf, type Known, type SidebarGroup } from './arrange'

const iconOf = (name: string): IconName => (name in icons ? (name as IconName) : 'folder')

type SidebarPlace<App extends Known> =
  | { kind: 'pin'; id: string; app: App }
  | { kind: 'page'; id: string; page: Page }
  | (Omit<SidebarGroup<App>, 'icon'> & {
      kind: 'group'
      icon: IconName
      word: string
      /** What stands beside its icon. */
      label: string
    })

/** The sidebar of this person, in words and icons. */
export function useSidebar() {
  const { t } = useTranslation()
  const { apps } = useApps()
  const now = usePreferences()
  const pages = usePages()
  type Shown = (typeof apps)[number]
  /** A name of its own, or the app's word for it. */
  const wordOf = ({ id, name }: Pick<SidebarGroup<Shown>, 'id' | 'name'>): string =>
    name ?? t(`category.${id as Category}`)
  const groups = allGroups(apps, now).map((group) => ({
    ...group,
    icon: iconOf(group.icon),
    word: wordOf(group),
  }))
  const places = sidebarOf(
    apps,
    now,
    pages.map(({ id }) => id),
  )
  const entries = places.flatMap((entry): SidebarPlace<Shown>[] => {
    if (entry.kind === 'pin') return [entry]
    if (entry.kind === 'page') {
      const page = pages.find(({ id }) => id === entry.id)
      return page ? [{ ...entry, page }] : []
    }
    const word = wordOf(entry)
    // With one app in it, the group is that app. Unless somebody has named the group.
    const label = entry.name ?? (entry.apps.length > 1 ? word : (entry.apps[0]?.name ?? ''))
    return [{ ...entry, icon: iconOf(entry.icon), word, label }]
  })
  return {
    /** All of them, also what does not show. */
    groups,
    groupById: (id: string) => groups.find((group) => group.id === id),
    entries,
  }
}
