import { useTranslation } from 'react-i18next'
import { StatusChip } from '../app/shell'
import { Menu } from '../ui'
import { scenarios, setScenario, useScenario } from './scenario'

/** Says that nothing here is real, and switches between the states of the made-up house. */
export function SampleChip() {
  const { t } = useTranslation()
  const scenario = useScenario()
  return (
    <Menu
      side="top"
      trigger={<StatusChip icon="shapes">{t('sample.title')}</StatusChip>}
      groups={[
        {
          label: t('sample.explain'),
          entries: scenarios.map((id) => ({
            label: t(`sample.${id}`),
            disabled: id === scenario,
            onSelect: () => {
              setScenario(id)
            },
          })),
        },
      ]}
    />
  )
}
