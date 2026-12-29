import type { App } from '@let-there-be/shared'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { logoOf } from '../art/appLogos'
import { isOwnPicture, pictureUrl } from '../art/pictures'
import { useServer } from '../server/queries'
import { LogoTile, Status } from '../ui'
import { icons, type IconName } from '../ui/icons'
import { usePreferences } from './preferences'
import { named } from './sidebar/arrange'

export const useAppList = () => useServer<{ apps: App[] }>('/apps')

const none: readonly App[] = []

/** Undefined for an icon that this version does not have. */
const iconOf = (name: string): IconName | undefined =>
  name in icons ? (name as IconName) : undefined

/** The apps this person may see. The shell waits for them, so below it they are there. */
export function useApps() {
  const all = useAppList().data?.apps ?? none
  const { ownApps } = usePreferences()
  // With the names this person has given them, everywhere.
  const apps = useMemo(() => named(all, { ownApps }), [all, ownApps])
  return { apps, appOf: (id: string) => apps.find((app) => app.id === id) }
}

/** An address as people read it. */
export const shortAddress = (address: string): string =>
  address.replace(/^https?:\/\//, '').replace(/\/$/, '')

export function AppTile({
  app: { name, entry, icon },
  size,
}: {
  app: Pick<App, 'name' | 'entry'> & { icon?: string | undefined }
  size?: 'icon' | 'small' | 'large'
}) {
  return (
    <LogoTile
      name={name}
      logo={entry ? logoOf(entry) : undefined}
      {...(icon && (isOwnPicture(icon) ? { picture: pictureUrl(icon) } : { icon: iconOf(icon) }))}
      {...(size && { size })}
    />
  )
}

const states = {
  online: ['ok', 'running'],
  unreachable: ['bad', 'silent'],
  waiting: ['idle', 'waiting'],
} as const

export function AppStatus({ state }: Pick<App, 'state'>) {
  const { t } = useTranslation()
  const [tone, word] = states[state]
  return <Status tone={tone} word={t(`state.${word}`)} />
}
