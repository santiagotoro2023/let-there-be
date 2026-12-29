import type { App } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { logoOf } from '../art/appLogos'
import { useServer } from '../server/queries'
import { LogoTile, Status } from '../ui'

export const useAppList = () => useServer<{ apps: App[] }>('/apps')

const none: readonly App[] = []

/** The apps this person may see. The shell waits for them, so below it they are there. */
export function useApps() {
  const apps = useAppList().data?.apps ?? none
  return { apps, appOf: (id: string) => apps.find((app) => app.id === id) }
}

/** An address as people read it. */
export const shortAddress = (address: string): string =>
  address.replace(/^https?:\/\//, '').replace(/\/$/, '')

export function AppTile({
  app: { name, entry },
  size,
}: {
  app: Pick<App, 'name' | 'entry'>
  size?: 'small' | 'large'
}) {
  return <LogoTile name={name} logo={entry ? logoOf(entry) : undefined} {...(size && { size })} />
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
