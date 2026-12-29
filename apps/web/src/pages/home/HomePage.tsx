import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'

export function HomePage() {
  const { t } = useTranslation()
  return <Stage title={t('home.title')} description={t('home.empty')} />
}
