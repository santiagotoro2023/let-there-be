import type { Group, Role } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { useViewer } from '../../app/session'
import { call } from '../../server/api'
import { askAgain } from '../../server/queries'
import { Button, Checkbox, copyText, RadioGroup, Sheet, TextField, toast } from '../../ui'
import { useNames } from './people'
import styles from './settings.module.css'

/** A link that works once: shown to copy, never again afterwards. */
export function LinkToCopy({ name, link }: { name: string; link: string }) {
  const { t } = useTranslation()
  return (
    <div className={styles.link}>
      <TextField label={t('users.link', { name })} code readOnly value={link} />
      <Button
        icon="copy"
        onClick={() => {
          copyText(link).then(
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
  )
}

export function InviteSheet({
  roles,
  groups,
  onClose,
}: {
  roles: readonly Role[]
  groups: readonly Group[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { role: mine } = useViewer()
  const { roleName } = useNames()
  const [name, setName] = useState('')
  const [role, setRole] = useState('member')
  const [chosen, setChosen] = useState<readonly string[]>([])
  const [link, setLink] = useState<string>()
  const [busy, setBusy] = useState(false)

  const create = async () => {
    setBusy(true)
    await attempt(t('users.notInvited'), async () => {
      const made = await call<{ link: string }>('POST', '/invitations', {
        displayName: name,
        roleId: role,
        groupIds: chosen,
      })
      setLink(made.link)
      await askAgain('/people')
    })
    setBusy(false)
  }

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
              busy={busy}
              onClick={() => void create()}
            >
              {t('users.createLink')}
            </Button>
          </>
        )
      }
    >
      {link ? (
        <LinkToCopy name={name.trim()} link={link} />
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
            options={roles
              .filter(({ base }) => base !== 'owner' || mine === 'owner')
              .map((one) => ({
                value: one.id,
                label: roleName(one),
                hint: t(`roles.texts.${one.base}`),
              }))}
          />
          {groups.map((group) => (
            <Checkbox
              key={group.id}
              label={t('users.inGroup', { group: group.name })}
              checked={chosen.includes(group.id)}
              onChange={(on) => {
                setChosen((all) =>
                  on ? [...all, group.id] : all.filter((other) => other !== group.id),
                )
              }}
            />
          ))}
        </div>
      )}
    </Sheet>
  )
}
