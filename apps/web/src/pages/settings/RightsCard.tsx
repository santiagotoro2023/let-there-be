import type { Grant } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { levelOf, levels, setLevel, type Holder } from '../../app/rights'
import { AppTile, useApps } from '../../app/apps'
import { Card, EmptyState, Row, Segmented } from '../../ui'

/** One line per app: what a role, a group or a person may do there. */
export function RightsCard({ holder, grants }: { holder: Holder; grants: readonly Grant[] }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { apps } = useApps()
  if (apps.length === 0) {
    return <EmptyState title={t('roles.noApps')} text={t('roles.noAppsText')} />
  }
  return (
    <Card>
      {apps.map(({ id, name, entry }) => (
        <Row
          key={id}
          tile={<AppTile app={{ name, entry }} />}
          title={name}
          end={
            <Segmented
              label={t('roles.of', { app: name })}
              value={levelOf(grants, holder, id)}
              onChange={(level) =>
                void attempt(t('roles.notChanged'), () => setLevel(grants, holder, id, level))
              }
              options={levels.map((value) => ({ value, label: t(`roles.levels.${value}`) }))}
            />
          }
        />
      ))}
    </Card>
  )
}
