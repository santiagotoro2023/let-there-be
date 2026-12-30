import type { App } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { useModels } from './models'

/** What is in memory now. Nothing for whoever may not see the models, or while it is away. */
export function Headline({ app }: { app: App }) {
  const { t } = useTranslation()
  const { data } = useModels(app)
  if (!data) return null
  const [first, ...more] = data.models.filter(({ loaded }) => loaded)
  if (!first) return t('models.noneLoaded')
  return more.length > 0
    ? t('models.andMore', { name: first.name, count: more.length })
    : first.name
}
