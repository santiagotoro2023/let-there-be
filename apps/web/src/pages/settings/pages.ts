import type { IconName } from '../../ui'

/** The pages of the settings in their groups (docs/SCREENS.md section 9). */
export const settingsGroups = [
  { id: 'you', pages: ['account', 'appearance', 'sidebar', 'shortcuts', 'my-alerts'] },
  {
    id: 'administration',
    pages: [
      'users',
      'groups',
      'roles',
      'providers',
      'networks',
      'defaults',
      'helper',
      'backup',
      'update',
      'about',
    ],
  },
] as const

/** Not in the list beside the page: it is for few, and Appearance leads there under "Expert". */
export const quietPages = ['words'] as const

export type SettingsPage =
  (typeof settingsGroups)[number]['pages'][number] | (typeof quietPages)[number]

export const settingsIcons: Record<SettingsPage, IconName> = {
  account: 'user',
  appearance: 'colors-swatch',
  sidebar: 'layout',
  shortcuts: 'keyboard',
  'my-alerts': 'bell',
  words: 'message-text',
  users: 'user-plus',
  groups: 'users',
  roles: 'key',
  providers: 'link',
  networks: 'shield',
  defaults: 'sliders',
  helper: 'robot',
  backup: 'save',
  update: 'reload',
  about: 'circle-info',
}
