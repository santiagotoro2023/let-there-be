import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { agoIn, useLocale } from '../../i18n/format'
import {
  changePerson,
  invite,
  usePeople,
  viewAs,
  type Person,
  type RoleId,
} from '../../sample/people'
import {
  Button,
  Checkbox,
  RadioGroup,
  Sheet,
  Status,
  Table,
  TextField,
  toast,
  type MenuGroups,
} from '../../ui'
import { useBlock } from './useBlock'
import styles from './settings.module.css'

const invitable = ['admin', 'member', 'guest'] as const

function InviteSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [role, setRole] = useState<(typeof invitable)[number]>('member')
  const [family, setFamily] = useState(false)
  const [link, setLink] = useState<string>()

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('users.invite')}
      description={t('users.inviteText')}
      actions={
        link ? (
          <Button size="footer" look="primary" onClick={onClose}>
            {t('home.done')}
          </Button>
        ) : (
          <>
            <Button size="footer" onClick={onClose}>
              {t('ui.cancel')}
            </Button>
            <Button
              size="footer"
              look="primary"
              disabled={!name.trim()}
              onClick={() => {
                invite({ name: name.trim(), role, groups: family ? ['family'] : [] })
                setLink('https://home.example.ch/invitation/sample')
              }}
            >
              {t('users.createLink')}
            </Button>
          </>
        )
      }
    >
      {link ? (
        <div className={styles.link}>
          <TextField label={t('users.link', { name })} code readOnly value={link} />
          <Button
            icon="copy"
            onClick={() => {
              navigator.clipboard.writeText(link).then(
                () => {
                  toast.done(t('users.linkCopied'))
                },
                () => {
                  toast.failed(t('errors.notCopied'), t('errors.notCopiedText'))
                },
              )
            }}
          >
            {t('users.copy')}
          </Button>
        </div>
      ) : (
        <div className={styles.fields}>
          <TextField
            label={t('users.name')}
            help={t('users.nameHelp')}
            value={name}
            onChange={(event) => {
              setName(event.target.value)
            }}
          />
          <RadioGroup
            label={t('users.role')}
            value={role}
            onChange={setRole}
            options={invitable.map((value) => ({
              value,
              label: t(`roles.names.${value}`),
              hint: t(`roles.texts.${value}`),
            }))}
          />
          <Checkbox label={t('users.inFamily')} checked={family} onChange={setFamily} />
        </div>
      )}
    </Sheet>
  )
}

export function UsersPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const people = usePeople()
  const [inviting, setInviting] = useState(false)
  const block = useBlock()

  const menu = (person: Person): MenuGroups =>
    person.role === 'owner'
      ? [{ entries: [{ label: t('users.lastOwner'), disabled: true, onSelect: () => undefined }] }]
      : [
          {
            label: t('users.role'),
            entries: invitable.map((role: RoleId) => ({
              label: t(`roles.names.${role}`),
              disabled: person.role === role,
              onSelect: () => {
                const before = person.role
                changePerson(person.id, { role })
                toast.done(
                  t('users.roleChanged', { name: person.name, role: t(`roles.names.${role}`) }),
                  {
                    undo: () => {
                      changePerson(person.id, { role: before })
                    },
                  },
                )
              },
            })),
          },
          {
            entries: [
              {
                label: t('roles.viewAs', { name: person.name }),
                icon: 'eye',
                onSelect: () => {
                  viewAs(person)
                  // This page is not for them.
                  void navigate({ to: '/' })
                },
              },
              {
                label: person.state === 'blocked' ? t('users.unblock') : t('users.block'),
                icon: 'lock',
                onSelect: () => {
                  block(person)
                },
              },
            ],
          },
        ]

  return (
    <Stage
      title={t('settings.pages.users')}
      description={t('users.text')}
      actions={
        <Button
          look="primary"
          icon="plus"
          onClick={() => {
            setInviting(true)
          }}
        >
          {t('users.invite')}
        </Button>
      }
    >
      <Table
        label={t('settings.pages.users')}
        entries={people}
        idOf={({ id }) => id}
        nameOf={({ name }) => name}
        sortedBy={{ id: 'name', desc: false }}
        link={({ id }) => <Link to="/settings/users/$user" params={{ user: id }} />}
        menu={menu}
        columns={[
          {
            id: 'name',
            header: t('users.name'),
            cell: ({ name }) => name,
            sortBy: ({ name }) => name,
          },
          {
            id: 'role',
            header: t('users.role'),
            cell: ({ role }) => t(`roles.names.${role}`),
            sortBy: ({ role }) => role,
          },
          {
            id: 'groups',
            header: t('users.groups'),
            cell: ({ groups }) =>
              groups.map((group) => t(`users.group.${group}`)).join(', ') || t('users.noGroup'),
          },
          {
            id: 'factor',
            header: t('users.factor'),
            cell: ({ factor }) =>
              factor === 'none' ? (
                <Status tone="warn" word={t('users.factors.none')} />
              ) : (
                t(`users.factors.${factor}`)
              ),
            sortBy: ({ factor }) => factor,
          },
          {
            id: 'seen',
            header: t('users.seen'),
            cell: ({ seen }) => (seen === undefined ? t('users.never') : agoIn(locale, seen)),
            sortBy: ({ seen }) => seen,
          },
          {
            id: 'state',
            header: t('apps.state'),
            cell: ({ state }) => (
              <Status
                tone={state === 'active' ? 'ok' : state === 'blocked' ? 'bad' : 'idle'}
                word={t(`users.states.${state}`)}
              />
            ),
            sortBy: ({ state }) => state,
          },
        ]}
      />
      {inviting && (
        <InviteSheet
          onClose={() => {
            setInviting(false)
          }}
        />
      )}
    </Stage>
  )
}
