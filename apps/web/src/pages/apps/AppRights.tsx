import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { levelOf, levels, setLevel, type Holder } from '../../app/rights'
import { usePeople, useRoles } from '../../server/queries'
import { Card, Row, Segmented } from '../../ui'
import { useNames } from '../settings/people'

/** The other side of the roles: who may do what with this one app. */
export function AppRights({ app, name }: { app: string; name: string }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { roleName } = useNames()
  const people = usePeople().data?.people ?? []
  return (
    <Loaded from={useRoles()}>
      {({ roles, groups, grants }) => {
        const lines: { id: string; title: string; who: typeof people; holder: Holder }[] = [
          ...roles
            .filter(({ base }) => base === 'member' || base === 'guest')
            .map((role) => ({
              id: role.id,
              title: t('appSettings.role', { role: roleName(role) }),
              who: people.filter(({ roleId }) => roleId === role.id),
              holder: { roleId: role.id },
            })),
          ...groups.map((group) => ({
            id: group.id,
            title: t('appSettings.group', { group: group.name }),
            who: people.filter(({ groupIds }) => groupIds.includes(group.id)),
            holder: { groupId: group.id },
          })),
        ]
        return (
          <Card>
            {lines.map(({ id, title, who, holder }) => (
              <Row
                key={id}
                title={title}
                description={who.map(({ displayName }) => displayName).join(', ')}
                end={
                  <Segmented
                    label={`${title}, ${name}`}
                    value={levelOf(grants, holder, app)}
                    onChange={(level) =>
                      void attempt(t('roles.notChanged'), () =>
                        setLevel(grants, holder, app, level),
                      )
                    }
                    options={levels.map((value) => ({
                      value,
                      label: t(`roles.levels.${value}`),
                    }))}
                  />
                }
              />
            ))}
          </Card>
        )
      }}
    </Loaded>
  )
}
