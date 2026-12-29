import type { App } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Icon, PanelCard } from '../../ui'
import { ServicePanel } from '../ServicePanel'
import { useModels } from './models'

export function OllamaPanel({ app }: { app: App }) {
  const { t } = useTranslation()
  const models = useModels(app).data?.models
  const loaded = models?.filter((model) => model.loaded).length ?? 0
  return (
    <ServicePanel app={app}>
      <PanelCard
        title={t('models.title')}
        lead={<Icon name="database" />}
        {...(models && {
          second: t('models.count', { count: models.length, loaded }),
        })}
        link={<Link to="/a/$app/$" params={{ app: app.id, _splat: 'models' }} />}
      />
    </ServicePanel>
  )
}
