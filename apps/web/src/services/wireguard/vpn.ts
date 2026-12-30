import type { App, VpnDevice, VpnServer } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { agoIn, minutesSince, useLocale } from '../../i18n/format'
import type { Tone } from '../../ui'
import { useRead } from '../service'

export const useVpn = (app: App) => useRead<VpnServer>(app, 'server', {}, { every: 5 })

export const mayChangeDevices = (app: App) => app.actions.includes('device.add')
export const mayChangeServer = (app: App) => app.actions.includes('server.change')

export function useVpnWords() {
  const { t } = useTranslation()
  const locale = useLocale()
  return {
    locale,
    state: ({ on, isConnected, lastSeen }: VpnDevice): { tone: Tone; word: string } => {
      if (!on) return { tone: 'idle', word: t('vpn.off') }
      if (isConnected) return { tone: 'ok', word: t('vpn.connected') }
      return {
        tone: 'idle',
        word: lastSeen === null ? t('vpn.never') : agoIn(locale, minutesSince(lastSeen)),
      }
    },
  }
}
