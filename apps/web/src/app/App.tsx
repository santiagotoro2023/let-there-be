import { useTranslation } from 'react-i18next'

export function App() {
  const { t } = useTranslation()
  return (
    <main>
      <h1>{t('home.title')}</h1>
      <p>{t('home.empty')}</p>
    </main>
  )
}
