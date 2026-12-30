import type { App } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { useVpn } from './vpn'

/** How many devices are connected. Nothing while nobody can say. */
export function Headline({ app }: { app: App }) {
  const { t } = useTranslation()
  const { data } = useVpn(app)
  if (!data) return null
  return t('vpn.count', { count: data.devices.filter(({ isConnected }) => isConnected).length })
}
