import type { Group, Invitation, Person, Role } from '@let-there-be/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useList } from '../../app/lists'
import { useProblems } from '../../app/problems'
import { useViewer, viewAs } from '../../app/session'
import { Stage } from '../../app/shell'
import { agoIn, minutesSince, useLocale } from '../../i18n/format'
import { call } from '../../server/api'
import { askAgain, usePeople, useRoles } from '../../server/queries'
import { Button, Status, Table, toast, type MenuGroups } from '../../ui'
import { InviteSheet } from './LinkSheet'
import { useNames, usePersonActions } from './people'

type Line =
  { person: Person; invitation?: undefined } | { invitation: Invitation; person?: undefined }

function PeopleTable({
  people,
  invitations,
  roles,
  groups,
}: {
  people: readonly Person[]
  invitations: readonly Invitation[]
  roles: readonly Role[]
  groups: readonly Group[]
}) {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const { attempt } = useProblems()
  const { arrangement } = useList('users')
  const { me, role: mine } = useViewer()
  const { change, block } = usePersonActions()
  const { roleName, groupNames } = useNames()
  const roleOf = (id: string) => roles.find((role) => role.id === id)
  const nameOf = (id: string) => {
    const role = roleOf(id)
    return role ? roleName(role) : ''
  }

  const menuOf = (person: Person): MenuGroups => {
    const { id, displayName: name, roleId, state } = person
    const untouchable = roleOf(roleId)?.base === 'owner' && mine !== 'owner'
    if (untouchable) {
      return [
        { entries: [{ label: t('users.onlyOwners'), disabled: true, onSelect: () => undefined }] },
      ]
    }
    return [
      {
        label: t('users.role'),
        entries: roles
          .filter(({ base }) => base !== 'owner' || mine === 'owner')
          .map((role) => ({
            label: roleName(role),
            disabled: role.id === roleId,
            onSelect: () =>
              void change(person, { roleId: role.id }).then((worked) => {
                if (!worked) return
                toast.done(t('users.roleChanged', { name, role: roleName(role) }), {
                  undo: () => void change(person, { roleId }),
                })
              }),
          })),
      },
      {
        entries: [
          {
            label: t('roles.viewAs', { name }),
            icon: 'eye',
            disabled: id === me.id,
            onSelect: () =>
              void attempt(t('roles.notViewed'), async () => {
                await viewAs('person', id, name)
                // This page is not for them.
                await navigate({ to: '/' })
              }),
          },
          {
            label: state === 'blocked' ? t('users.unblock') : t('users.block'),
            icon: 'lock',
            disabled: id === me.id,
            onSelect: () => void block(person),
          },
        ],
      },
    ]
  }

  const lines: Line[] = [
    ...people.map((person) => ({ person })),
    ...invitations.map((invitation) => ({ invitation })),
  ]
  const of = ({ person, invitation }: Line) => person ?? invitation

  return (
    <Table
      label={t('settings.pages.users')}
      entries={lines}
      idOf={(line) => of(line).id}
      nameOf={(line) => of(line).displayName}
      sortedBy={{ id: 'name', desc: false }}
      arrangement={arrangement}
      link={({ person }) =>
        person && <Link to="/settings/users/$user" params={{ user: person.id }} />
      }
      menu={({ person, invitation }) =>
        person
          ? menuOf(person)
          : [
              {
                entries: [
                  {
                    label: t('users.withdraw'),
                    destructive: true,
                    onSelect: () =>
                      void attempt(t('users.notWithdrawn'), async () => {
                        await call('DELETE', `/invitations/${invitation.id}`)
                        await askAgain('/people')
                        toast.done(t('users.withdrawn', { name: invitation.displayName }))
                      }),
                  },
                ],
              },
            ]
      }
      columns={[
        {
          id: 'name',
          header: t('users.name'),
          cell: (line) => of(line).displayName,
          sortBy: (line) => of(line).displayName,
        },
        {
          id: 'role',
          header: t('users.role'),
          cell: (line) => nameOf(of(line).roleId),
          sortBy: (line) => nameOf(of(line).roleId),
        },
        {
          id: 'groups',
          header: t('users.groups'),
          cell: (line) => groupNames(of(line).groupIds, groups) || t('users.noGroup'),
        },
        {
          id: 'factor',
          header: t('users.factor'),
          cell: ({ person }) =>
            person &&
            (person.secondFactor ? (
              t('users.factors.there')
            ) : (
              <Status tone="warn" word={t('users.factors.none')} />
            )),
          sortBy: ({ person }) => Number(person?.secondFactor ?? false),
        },
        {
          id: 'seen',
          header: t('users.seen'),
          cell: ({ person }) =>
            person?.lastSeenAt ? agoIn(locale, minutesSince(person.lastSeenAt)) : t('users.never'),
          sortBy: ({ person }) =>
            person?.lastSeenAt ? minutesSince(person.lastSeenAt) : undefined,
        },
        {
          id: 'state',
          header: t('apps.state'),
          cell: ({ person }) => {
            const state = person?.state ?? 'invited'
            return (
              <Status
                tone={state === 'active' ? 'ok' : state === 'blocked' ? 'bad' : 'idle'}
                word={t(`users.states.${state}`)}
              />
            )
          },
          sortBy: ({ person }) => person?.state ?? 'invited',
        },
      ]}
    />
  )
}

export function UsersPage() {
  const { t } = useTranslation()
  const people = usePeople()
  const roles = useRoles()
  const [inviting, setInviting] = useState(false)
  return (
    <Stage
      title={t('settings.pages.users')}
      description={t('users.text')}
      actions={
        <Button
          look="primary"
          icon="plus"
          disabled={!roles.data}
          onClick={() => {
            setInviting(true)
          }}
        >
          {t('users.invite')}
        </Button>
      }
    >
      <Loaded from={people}>
        {(data) => <Loaded from={roles}>{(more) => <PeopleTable {...data} {...more} />}</Loaded>}
      </Loaded>
      {inviting && roles.data && (
        <InviteSheet
          roles={roles.data.roles}
          groups={roles.data.groups}
          onClose={() => {
            setInviting(false)
          }}
        />
      )}
    </Stage>
  )
}
