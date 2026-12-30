import type { App } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { useMachines } from './machines'

/** How many machines run. Nothing while they cannot be read. */
export function Headline({ app }: { app: App }) {
  const { t } = useTranslation()
  const { data } = useMachines(app)
  if (!data) return null
  if (data.machines.length === 0) return t('machines.none')
  return t('machines.count', {
    running: data.machines.filter(({ state }) => state === 'running').length,
    total: data.machines.length,
  })
}
