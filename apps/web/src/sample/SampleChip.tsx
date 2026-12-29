import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { StatusChip } from '../app/shell'
import { Menu } from '../ui'
import { signInAs, usePeople, useViewer } from './people'
import { beginSetup } from './setup'
import { scenarios, setScenario, useScenario } from './scenario'

/** Says that nothing here is real, and switches between the states of the prototype. */
export function SampleChip() {
  const { t } = useTranslation()
  const navigate = useNavigate()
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
        {
          label: t('sample.pages'),
          entries: [
            {
              label: t('sample.setup'),
              onSelect: () => {
                setScenario('first')
                signInAs('marco')
                beginSetup('first')
                void navigate({ to: '/setup/$step', params: { step: 'language' } })
              },
            },
            {
              label: t('sample.invited'),
              onSelect: () => {
                beginSetup('invited')
                void navigate({ to: '/setup/$step', params: { step: 'language' } })
              },
            },
            {
              label: t('signIn.title'),
              onSelect: () => void navigate({ to: '/sign-in' }),
            },
          ],
        },
      ]}
    />
  )
}
