import { useTranslation } from 'react-i18next'
import { StatusChip } from '../app/shell'
import { Menu } from '../ui'
import { signInAs, usePeople, useViewer } from './people'
import { scenarios, setScenario, useScenario } from './scenario'

/** Says that nothing here is real, and switches between the states of the prototype. */
export function SampleChip() {
  const { t } = useTranslation()
  const scenario = useScenario()
  const people = usePeople()
  const { person } = useViewer()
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
        {
          label: t('sample.signedInAs'),
          entries: people
            .filter(({ state }) => state === 'active')
            .map(({ id, name, role }) => ({
              label: `${name}, ${t(`roles.names.${role}`)}`,
              disabled: id === person.id,
              onSelect: () => {
                signInAs(id)
              },
            })),
        },
      ]}
    />
  )
}
