import type { App } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { useWeb } from './web'

/** How many sites there are, or that nobody gets to any of them. */
export function Headline({ app }: { app: App }) {
  const { t } = useTranslation()
  const { data } = useWeb(app)
  if (!data) return null
  if (!data.isRunning) return t('web.notRunning')
  return t('web.count', { count: data.sites.filter(({ isOn }) => isOn).length })
}
