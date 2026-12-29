import type { IconName } from '../../ui'

/** The pages of the settings in their groups (docs/SCREENS.md section 9). */
export const settingsGroups = [
  { id: 'you', pages: ['account', 'appearance', 'sidebar', 'shortcuts', 'my-alerts'] },
  {
    id: 'administration',
    pages: ['users', 'groups', 'roles', 'providers', 'networks', 'defaults', 'about'],
  },
] as const

export type SettingsPage = (typeof settingsGroups)[number]['pages'][number]

export const settingsIcons: Record<SettingsPage, IconName> = {
  account: 'user',
  appearance: 'colors-swatch',
  sidebar: 'layout',
  shortcuts: 'keyboard',
  'my-alerts': 'bell',
  users: 'user-plus',
  groups: 'users',
  roles: 'key',
  providers: 'link',
  networks: 'shield',
  defaults: 'sliders',
  about: 'circle-info',
}
