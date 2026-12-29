import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { logoOf } from '../../art/appLogos'
import { useHouse } from '../../sample/house'
import {
  changeRole,
  levels,
  roleIds,
  usePeople,
  useRoles,
  viewAs,
  type RoleId,
} from '../../sample/people'
import { Button, Card, LogoTile, Notice, Row, Section, Segmented, Tabs } from '../../ui'

export function RolesPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { allApps } = useHouse()
  const people = usePeople()
  const rights = useRoles()
  const [role, setRole] = useState<RoleId>('member')
  const name = t(`roles.names.${role}`)

  return (
    <Stage
      title={t('settings.pages.roles')}
      description={t('roles.text')}
      actions={
        <Button
          icon="eye"
          disabled={role === 'owner'}
          onClick={() => {
            viewAs({ name, role, groups: [] })
            // This page is not for them.
            void navigate({ to: '/' })
          }}
        >
          {t('roles.viewAs', { name })}
        </Button>
      }
    >
      <Tabs
        label={t('settings.pages.roles')}
        value={role}
        onChange={setRole}
        panel={role}
        tabs={roleIds.map((id) => ({
          value: id,
          label: t(`roles.names.${id}`),
          count: people.filter((person) => person.role === id).length,
        }))}
      >
        {role === 'owner' || role === 'admin' ? (
          <Notice title={t(`roles.everything.${role}`)} text={t('roles.fixed')} />
        ) : (
          <Section title={t('roles.perApp')} description={t(`roles.texts.${role}`)}>
            <Card>
              {allApps.map((app) => (
                <Row
                  key={app.id}
                  tile={<LogoTile name={app.name} logo={logoOf(app.id)} />}
                  title={app.name}
                  end={
                    <Segmented
                      label={t('roles.of', { app: app.name })}
                      value={rights[role][app.id] ?? 'none'}
                      onChange={(level) => {
                        changeRole(role, app.id, level)
                      }}
                      options={levels.map((value) => ({
                        value,
                        label: t(`roles.levels.${value}`),
                      }))}
                    />
                  }
                />
              ))}
            </Card>
          </Section>
        )}
      </Tabs>
    </Stage>
  )
}
