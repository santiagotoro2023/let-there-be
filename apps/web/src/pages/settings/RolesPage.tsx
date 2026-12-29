import type { Grant, Group, Role } from '@let-there-be/shared'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { viewAs } from '../../app/session'
import { Stage } from '../../app/shell'
import { call } from '../../server/api'
import { askAgain, usePeople, useRoles } from '../../server/queries'
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  Menu,
  Notice,
  Row,
  Section,
  Switch,
  Tabs,
  toast,
} from '../../ui'
import { NameDialog } from '../../app/NameDialog'
import { useNames } from './people'
import { RightsCard } from './RightsCard'

function RolesStage({ roles, grants }: { roles: readonly Role[]; grants: readonly Grant[] }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { attempt } = useProblems()
  const { roleName } = useNames()
  const people = usePeople().data?.people ?? []
  const [chosen, setChosen] = useState('member')
  const [copying, setCopying] = useState(false)
  const role = roles.find(({ id }) => id === chosen) ?? roles[0]
  if (!role) return null
  const { id, base } = role
  const name = roleName(role)
  const fixed = base === 'owner' || base === 'admin' ? base : undefined

  return (
    <Stage
      title={t('settings.pages.roles')}
      description={t('roles.text')}
      actions={
        <>
          <Button
            icon="eye"
            disabled={base === 'owner'}
            onClick={() =>
              void attempt(t('roles.notViewed'), async () => {
                await viewAs('role', id, name)
                // This page is not for them.
                await navigate({ to: '/' })
              })
            }
          >
            {t('roles.viewAs', { name })}
          </Button>
          <Menu
            trigger={
              <IconButton
                icon="more-horizontal"
                label={t('ui.actionsFor', { name })}
                look="secondary"
              />
            }
            groups={[
              {
                entries: [
                  {
                    label: t('roles.copy', { name }),
                    icon: 'copy',
                    disabled: base === 'owner',
                    onSelect: () => {
                      setCopying(true)
                    },
                  },
                  {
                    label: t('roles.delete', { name }),
                    destructive: true,
                    disabled: role.name === null,
                    onSelect: () =>
                      void attempt(t('roles.notDeleted', { name }), async () => {
                        await call('DELETE', `/roles/${id}`)
                        setChosen('member')
                        await askAgain('/roles')
                        toast.done(t('users.deleted', { name }))
                      }),
                  },
                ],
              },
            ]}
          />
        </>
      }
    >
      <Tabs
        label={t('settings.pages.roles')}
        value={id}
        onChange={setChosen}
        panel={id}
        tabs={roles.map((one) => ({
          value: one.id,
          label: roleName(one),
          count: people.filter(({ roleId }) => roleId === one.id).length,
        }))}
      >
        {fixed && <Notice title={t(`roles.everything.${fixed}`)} text={t('roles.fixed')} />}
        <Section title={t('users.factor')}>
          <Card>
            <Row
              title={t('roles.factor')}
              description={t(fixed ? 'roles.factorFixed' : 'roles.factorText')}
              end={
                <Switch
                  label={t('roles.factor')}
                  checked={role.factorDemanded}
                  disabled={Boolean(fixed)}
                  onChange={(on) =>
                    void attempt(t('roles.notChanged'), async () => {
                      await call('PATCH', `/roles/${id}`, { factorDemanded: on })
                      await askAgain('/roles')
                    })
                  }
                />
              }
            />
          </Card>
        </Section>
        {!fixed && (
          <Section title={t('roles.perApp')} description={t(`roles.texts.${base}`)}>
            <RightsCard holder={{ roleId: id }} grants={grants} />
          </Section>
        )}
      </Tabs>
      {copying && (
        <NameDialog
          title={t('roles.copy', { name })}
          description={t('roles.copyText', { name })}
          confirm={t('roles.create')}
          onClose={() => {
            setCopying(false)
          }}
          onName={(next) =>
            attempt(t('roles.notCreated'), async () => {
              const made = await call<{ id: string }>('POST', '/roles', { from: id, name: next })
              await askAgain('/roles')
              setChosen(made.id)
            })
          }
        />
      )}
    </Stage>
  )
}

export function RolesPage() {
  const { t } = useTranslation()
  const roles = useRoles()
  if (roles.data) return <RolesStage {...roles.data} />
  return (
    <Stage title={t('settings.pages.roles')} description={t('roles.text')}>
      <Loaded from={roles}>{() => null}</Loaded>
    </Stage>
  )
}

function GroupsList({ groups, grants }: { groups: readonly Group[]; grants: readonly Grant[] }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const people = usePeople().data?.people ?? []
  return groups.map(({ id, name }) => (
    <Section
      key={id}
      title={name}
      description={
        people
          .filter(({ groupIds }) => groupIds.includes(id))
          .map(({ displayName }) => displayName)
          .join(', ') || t('groups.nobody')
      }
      action={
        <Button
          size="small"
          look="quiet"
          onClick={() =>
            void attempt(t('roles.notDeleted', { name }), async () => {
              await call('DELETE', `/groups/${id}`)
              await askAgain('/roles', '/people')
              toast.done(t('users.deleted', { name }))
            })
          }
        >
          {t('groups.delete')}
        </Button>
      }
    >
      <RightsCard holder={{ groupId: id }} grants={grants} />
    </Section>
  ))
}

/** Groups give rights on top of the role: "Family" may use the photos. */
export function GroupsPage() {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const roles = useRoles()
  const [creating, setCreating] = useState(false)
  const button = (
    <Button
      look="primary"
      icon="plus"
      onClick={() => {
        setCreating(true)
      }}
    >
      {t('groups.new')}
    </Button>
  )
  return (
    <Stage title={t('settings.pages.groups')} description={t('groups.text')} actions={button}>
      <Loaded from={roles}>
        {({ groups, grants }) =>
          groups.length > 0 ? (
            <GroupsList groups={groups} grants={grants} />
          ) : (
            <EmptyState title={t('groups.none')} text={t('groups.noneText')} />
          )
        }
      </Loaded>
      {creating && (
        <NameDialog
          title={t('groups.new')}
          description={t('groups.newText')}
          confirm={t('groups.create')}
          onClose={() => {
            setCreating(false)
          }}
          onName={(name) =>
            attempt(t('groups.notCreated'), async () => {
              await call('POST', '/groups', { name })
              await askAgain('/roles')
            })
          }
        />
      )}
    </Stage>
  )
}
