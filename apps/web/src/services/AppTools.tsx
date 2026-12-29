import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useHouse } from '../sample/house'
import { useViewer } from '../sample/people'
import { IconButton } from '../ui'

/** The two ways out of an app's list: its original, and its settings here. */
export function AppTools({ id }: { id: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { appOf } = useHouse()
  const { admin } = useViewer()
  const app = appOf(id)
  if (!app) return null
  return (
    <>
      <IconButton
        icon="external-link"
        look="quiet"
        label={t('apps.openIn', { name: app.name })}
        onClick={() => {
          window.open(`https://${app.address}`, '_blank', 'noreferrer')
        }}
      />
      {admin && (
        <IconButton
          icon="sliders"
          look="quiet"
          label={t('appSettings.of', { name: app.name })}
          onClick={() => void navigate({ to: '/a/$app/settings', params: { app: id } })}
        />
      )}
    </>
  )
}
