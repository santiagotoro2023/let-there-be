import type { Grant, Group, OwnSession, Person, Role } from '@let-there-be/shared'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RecentActivity } from '../../app/RecentActivity'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { reasonFor } from '../../app/rights'
import { useViewer, viewAs } from '../../app/session'
import { Stage } from '../../app/shell'
import { agoIn, minutesSince, useLocale } from '../../i18n/format'
import { useHouse } from '../../sample/house'
import { call, callConfirmed } from '../../server/api'
import { askAgain, usePeople, useRecentActivity, useRoles, useServer } from '../../server/queries'
import {
  Button,
  buttonClass,
  Card,
  Checkbox,
  ConfirmDialog,
  Dialog,
  IconButton,
  Menu,
  Row,
  Section,
  Select,
  Status,
  toast,
} from '../../ui'
import { NotFoundPage } from '../errors/ErrorPages'
import { Devices } from './Devices'
import { LinkToCopy } from './LinkSheet'
import { useNames, usePersonActions } from './people'
import { RightsCard } from './RightsCard'
import styles from './settings.module.css'

interface House {
  roles: readonly Role[]
  groups: readonly Group[]
  grants: readonly Grant[]
}

function PersonStage({ person, roles, groups, grants }: House & { person: Person }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const { attempt } = useProblems()
  const { me, role: mine } = useViewer()
  const { allApps } = useHouse()
  const { change, block } = usePersonActions()
  const { roleName } = useNames()
  const recent = useRecentActivity({ person: person.id })
  const devices = useServer<{ sessions: OwnSession[] }>(`/people/${person.id}/sessions`)
  const [asking, setAsking] = useState<'factor' | 'delete'>()
  const [link, setLink] = useState<string>()

  const { id, displayName: name, roleId, groupIds, secondFactor, lastSeenAt, state } = person
  const role = roles.find((one) => one.id === roleId)
  if (!role) return <NotFoundPage />
  const mayTouch = role.base !== 'owner' || mine === 'owner'
  const self = id === me.id
  const everything = role.base === 'owner' || role.base === 'admin' ? role.base : undefined
  const rights = allApps.flatMap((app) => {
    const { level, from } = reasonFor(person, role, grants, app.id)
    return level === 'none' ? [] : [{ app, level, from }]
  })
  const close = () => {
    setAsking(undefined)
  }

  return (
    <Stage
      width="settings"
      title={name}
      description={
        lastSeenAt
          ? t('users.lastSignIn', { time: agoIn(locale, minutesSince(lastSeenAt)) })
          : t('users.neverSignedIn')
      }
      actions={
        mayTouch &&
        !self && (
          <>
            <Button
              icon="eye"
              onClick={() =>
                void attempt(t('roles.notViewed'), async () => {
                  await viewAs('person', id, name)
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
                      label: t('users.wayBack'),
                      onSelect: () =>
                        void attempt(t('users.noWayBack'), async () => {
                          const made = await call<{ link: string }>(
                            'POST',
                            `/people/${id}/way-back`,
                          )
                          setLink(made.link)
                        }),
                    },
                    {
                      label: t('users.resetFactor'),
                      disabled: !secondFactor,
                      onSelect: () => {
                        setAsking('factor')
                      },
                    },
                    {
                      label: state === 'blocked' ? t('users.unblock') : t('users.block'),
                      onSelect: () => void block(person),
                    },
                  ],
                },
                {
                  entries: [
                    {
                      label: t('users.delete', { name }),
                      destructive: true,
                      onSelect: () => {
                        setAsking('delete')
                      },
                    },
                  ],
                },
              ]}
            />
          </>
        )
      }
    >
      <Section title={t('users.account')}>
        <Card>
          <Row
            title={t('users.role')}
            description={t(`roles.texts.${role.base}`)}
            {...(!mayTouch || (self && mine !== 'owner')
              ? { value: roleName(role) }
              : {
                  end: (
                    <Select
                      label={t('users.role')}
                      hideLabel
                      value={roleId}
                      onChange={(next) => void change(person, { roleId: next })}
                      options={roles
                        .filter(({ base }) => base !== 'owner' || mine === 'owner')
                        .map((one) => ({ value: one.id, label: roleName(one) }))}
                    />
                  ),
                })}
          />
          <Row
            title={t('users.groups')}
            {...(groups.length === 0
              ? { value: t('users.noGroups') }
              : {
                  end: (
                    <div className={styles.groups}>
                      {groups.map((group) => (
                        <Checkbox
                          key={group.id}
                          label={group.name}
                          checked={groupIds.includes(group.id)}
                          disabled={!mayTouch}
                          onChange={(on) =>
                            void change(person, {
                              groupIds: on
                                ? [...groupIds, group.id]
                                : groupIds.filter((other) => other !== group.id),
                            })
                          }
                        />
                      ))}
                    </div>
                  ),
                })}
          />
          <Row
            title={t('users.factor')}
            {...(!secondFactor && { description: t('users.noFactorText') })}
            end={
              <Status
                tone={secondFactor ? 'ok' : 'warn'}
                word={t(`users.factors.${secondFactor ? 'there' : 'none'}`)}
              />
            }
          />
          <Row
            title={t('apps.state')}
            end={
              <Status tone={state === 'active' ? 'ok' : 'bad'} word={t(`users.states.${state}`)} />
            }
          />
        </Card>
      </Section>
      <Section title={t('users.may', { name })} description={t('users.mayText')}>
        <Card>
          {everything ? (
            <Row
              title={t(`roles.everything.${everything}`)}
              value={t('users.from.role', { role: roleName(role) })}
            />
          ) : (
            <ul className={styles.rights}>
              {rights.length === 0 && <li className={styles.right}>{t('users.nothing')}</li>}
              {rights.map(({ app, level, from }) => (
                <li key={app.id} className={styles.right}>
                  {t(`roles.sentence.${level}`, { app: app.name })}
                  <span className={styles.reason}>
                    {from.kind === 'role'
                      ? t('users.from.role', { role: roleName(role) })
                      : from.kind === 'group'
                        ? t('users.from.group', {
                            group: groups.find((group) => group.id === from.id)?.name ?? '',
                          })
                        : t('users.from.person')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Section>
      {!everything && (
        <Section title={t('users.extra')} description={t('users.extraText', { name })}>
          <RightsCard holder={{ userId: id }} grants={grants} />
        </Section>
      )}
      {mayTouch && (
        <Section title={t('account.devices')}>
          <Loaded from={devices} rows={1}>
            {({ sessions }) => <Devices path={`/people/${id}/sessions`} sessions={sessions} />}
          </Loaded>
        </Section>
      )}
      <Section
        title={t('activity.title')}
        action={
          <Link to="/activity" search={{ person: id }} className={buttonClass({ size: 'small' })}>
            {t('users.allActivity')}
          </Link>
        }
      >
        <Card>
          <Loaded from={recent}>{({ entries }) => <RecentActivity entries={entries} />}</Loaded>
        </Card>
      </Section>
      <Dialog
        open={link !== undefined}
        onClose={() => {
          setLink(undefined)
        }}
        title={t('users.wayBack')}
        description={t('users.wayBackText', { name })}
        actions={
          <Button
            size="footer"
            look="primary"
            onClick={() => {
              setLink(undefined)
            }}
          >
            {t('home.done')}
          </Button>
        }
      >
        <LinkToCopy name={name} link={link ?? ''} />
      </Dialog>
      <ConfirmDialog
        open={asking === 'factor'}
        onClose={close}
        title={t('users.resetTitle', { name })}
        description={t('users.resetText')}
        confirm={t('users.resetFactor')}
        onConfirm={() => {
          close()
          void attempt(t('users.notChanged', { name }), async () => {
            const deed = { action: 'person.reset_factors', object: id } as const
            await callConfirmed(deed, 'DELETE', `/people/${id}/factors`)
            await askAgain('/people')
            toast.done(t('users.factorReset', { name }))
          })
        }}
      />
      <ConfirmDialog
        open={asking === 'delete'}
        onClose={close}
        title={t('users.deleteTitle', { name })}
        description={t('users.deleteText')}
        confirm={t('users.delete', { name })}
        destructive
        typed={{ text: name, label: t('users.typeName', { name }) }}
        onConfirm={() => {
          close()
          void attempt(t('users.notDeleted', { name }), async () => {
            const deed = { action: 'person.remove', object: id, typed: name } as const
            await callConfirmed(deed, 'DELETE', `/people/${id}`)
            await navigate({ to: '/settings/$page', params: { page: 'users' } })
            await askAgain('/people')
            toast.done(t('users.deleted', { name }))
          })
        }}
      />
    </Stage>
  )
}

/** One person: what they are, what they may do and why. */
export function UserPage() {
  const { t } = useTranslation()
  const { user } = useParams({ from: '/app/settings/users/$user' })
  const people = usePeople()
  const roles = useRoles()
  const waiting = (from: typeof people | typeof roles) => (
    <Stage width="settings" title={t('settings.pages.users')}>
      <Loaded<unknown> from={from}>{() => null}</Loaded>
    </Stage>
  )
  if (!people.data) return waiting(people)
  if (!roles.data) return waiting(roles)
  const person = people.data.people.find(({ id }) => id === user)
  return person ? <PersonStage person={person} {...roles.data} /> : <NotFoundPage />
}
