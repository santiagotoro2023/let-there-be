import type { App } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { daysLeft, useCertificates } from './certificates'
import { useWeb } from './web'

/** How many sites there are and when the first of their certificates ends, or that nobody gets to any of them. */
export function Headline({ app }: { app: App }) {
  const { t } = useTranslation()
  const { data } = useWeb(app)
  const certificates = useCertificates(app).data?.certificates ?? []
  if (!data) return null
  if (!data.isRunning) return t('web.notRunning')
  const sites = t('web.count', { count: data.sites.filter(({ isOn }) => isOn).length })
  const days = certificates.filter((one) => one.sites.length > 0).map(daysLeft)
  if (days.length === 0) return sites
  const count = Math.min(...days)
  return count < 0
    ? t('certificates.headlineOver', { sites })
    : t('certificates.headline', { sites, count })
}
