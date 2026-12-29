import { useNavigate, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { agoIn, useLocale } from '../../i18n/format'
import { useHouse } from '../../sample/house'
import {
  changePerson,
  getPeople,
  removePerson,
  restorePeople,
  rightOf,
  usePeople,
  useRoles,
  viewAs,
  type RoleId,
} from '../../sample/people'
import {
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  Menu,
  IconButton,
  Row,
  Section,
  Select,
  Status,
  TextField,
  toast,
} from '../../ui'
import { NotFoundPage } from '../errors/ErrorPages'
import { useBlock } from './useBlock'
import styles from './settings.module.css'

/** One person: what they are, what they may do and why. */
export function UserPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const { user } = useParams({ from: '/app/settings/users/$user' })
  const { allApps } = useHouse()
  const roles = useRoles()
  const block = useBlock()
  const [asking, setAsking] = useState<'factor' | 'delete'>()
  const [typed, setTyped] = useState('')
  const person = usePeople().find(({ id }) => id === user)
  if (!person) return <NotFoundPage />

  const { id, name, role, groups, factor, seen, state } = person
  const owner = role === 'owner'
  const rights = allApps.flatMap((app) => {
    const { level, from } = rightOf(person, app.id, roles)
    return level === 'none' ? [] : [{ app, level, from }]
  })
  const close = () => {
    setAsking(undefined)
    setTyped('')
  }

  return (
    <Stage
      width="settings"
      title={name}
      description={
        seen === undefined
          ? t('users.neverSignedIn')
          : t('users.lastSignIn', { time: agoIn(locale, seen) })
      }
      actions={
        !owner && (
          <>
            <Button
              icon="eye"
              onClick={() => {
                viewAs({ name, role, groups })
                // This page is not for them.
                void navigate({ to: '/' })
              }}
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
                      label: t('users.resetFactor'),
                      disabled: factor === 'none',
                      onSelect: () => {
                        setAsking('factor')
                      },
                    },
                    {
                      label: state === 'blocked' ? t('users.unblock') : t('users.block'),
                      onSelect: () => {
                        block(person)
                      },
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
            description={t(`roles.texts.${role}`)}
            {...(owner
              ? { value: t('roles.names.owner') }
              : {
                  end: (
                    <Select<RoleId>
                      label={t('users.role')}
                      hideLabel
                      value={role}
                      onChange={(next) => {
                        changePerson(id, { role: next })
                      }}
                      options={(['admin', 'member', 'guest'] as const).map((value) => ({
                        value,
                        label: t(`roles.names.${value}`),
                      }))}
                    />
                  ),
                })}
          />
          <Row
            title={t('users.groups')}
            end={
              <Checkbox
                label={t('users.group.family')}
                checked={groups.includes('family')}
                onChange={(on) => {
                  changePerson(id, { groups: on ? ['family'] : [] })
                }}
              />
            }
          />
          <Row
            title={t('users.factor')}
            {...(factor === 'none' && { description: t('users.noFactorText') })}
            end={
              <Status
                tone={factor === 'none' ? 'warn' : 'ok'}
                word={t(`users.factors.${factor}`)}
              />
            }
          />
          <Row
            title={t('apps.state')}
            end={
              <Status
                tone={state === 'active' ? 'ok' : state === 'blocked' ? 'bad' : 'idle'}
                word={t(`users.states.${state}`)}
              />
            }
          />
        </Card>
      </Section>
      <Section title={t('users.may', { name })} description={t('users.mayText')}>
        <Card>
          {owner || role === 'admin' ? (
            <Row
              title={t(`roles.everything.${role}`)}
              value={t('users.from.role', { role: t(`roles.names.${role}`) })}
            />
          ) : (
            <ul className={styles.rights}>
              {rights.length === 0 && <li className={styles.right}>{t('users.nothing')}</li>}
              {rights.map(({ app, level, from }) => (
                <li key={app.id} className={styles.right}>
                  {t(`roles.sentence.${level}`, { app: app.name })}
                  <span className={styles.reason}>
                    {from === 'role'
                      ? t('users.from.role', { role: t(`roles.names.${role}`) })
                      : t('users.from.group', { group: t('users.group.family') })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Section>
      <ConfirmDialog
        open={asking === 'factor'}
        onClose={close}
        title={t('users.resetTitle', { name })}
        description={t('users.resetText')}
        confirm={t('users.resetFactor')}
        onConfirm={() => {
          changePerson(id, { factor: 'none' })
          toast.done(t('users.factorReset', { name }))
          close()
        }}
      />
      <ConfirmDialog
        open={asking === 'delete'}
        onClose={close}
        title={t('users.deleteTitle', { name })}
        description={t('users.deleteText')}
        confirm={t('users.delete', { name })}
        destructive
        blocked={typed.trim() !== name}
        onConfirm={() => {
          const before = getPeople()
          close()
          void navigate({ to: '/settings/$page', params: { page: 'users' } })
          removePerson(id)
          toast.done(t('users.deleted', { name }), {
            undo: () => {
              restorePeople(before)
            },
          })
        }}
      >
        <TextField
          label={t('users.typeName', { name })}
          autoComplete="off"
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value)
          }}
        />
      </ConfirmDialog>
    </Stage>
  )
}
