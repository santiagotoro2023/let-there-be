import type { CatalogueEntry, NewApp } from '@let-there-be/shared'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { categoryIds, type Category } from '../../app/categories'
import { useProblems } from '../../app/problems'
import { call, refusal } from '../../server/api'
import { askAgain, useRoles } from '../../server/queries'
import { Button, Row, Select, Sheet, Switch, TextField, toast } from '../../ui'
import styles from './apps.module.css'
import { isNear } from './embedding'
import { useAddress } from './useAddress'

/** Who may use it: only admins, by role, or one group. */
const holders = (access: string): Pick<NewApp, 'roleIds' | 'groupIds'> => {
  if (access.startsWith('group:')) return { roleIds: [], groupIds: [access.slice(6)] }
  const roleIds = { admins: [], members: ['member'], everyone: ['member', 'guest'] }[access] ?? []
  return { roleIds, groupIds: [] }
}

/**
 * "I already have it" (docs/SCREENS.md section 6): one question after the other in one sheet.
 * Mounted only while it is open, so that each time starts empty.
 */
export function ConnectSheet({
  onClose,
  entry,
}: {
  onClose: () => void
  /** Known from the catalogue. Without it: any web app. */
  entry?: CatalogueEntry
}) {
  const { t } = useTranslation()
  const { say } = useProblems()
  const navigate = useNavigate()
  const groups = useRoles().data?.groups ?? []
  const { fields, text, busy, found, check, refuse } = useAddress(
    '',
    entry?.defaultPort ? { name: entry.name, port: entry.defaultPort } : undefined,
  )
  const [name, setName] = useState(entry?.name ?? '')
  const [category, setCategory] = useState<Category>(entry?.category ?? 'other')
  const [access, setAccess] = useState('admins')
  /** Undefined: as proposed. */
  const [wish, setWish] = useState<boolean>()
  const [adding, setAdding] = useState(false)
  // The browser asks nobody about a certificate inside a frame. It leaves the page empty.
  const fits = found?.fingerprint === null && isNear(found.address, location)
  const embed = found !== undefined && found.embeddable && (wish ?? fits)

  const add = async () => {
    if (!found) return
    const { address, fingerprint } = found
    setAdding(true)
    try {
      const app = { name, entry: entry?.id ?? null, category, address, fingerprint, embed }
      const { id } = await call<{ id: string }>('POST', '/apps', { ...app, ...holders(access) })
      await askAgain('/apps')
      onClose()
      toast.done(t('connect.added', { name: name.trim() }))
      void navigate({ to: '/a/$app', params: { app: id } })
    } catch (problem) {
      if (refusal(problem)?.detail === 'address_taken') refuse(say(problem))
      else toast.failed(t('connect.notAdded', { name }), say(problem))
      setAdding(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={entry ? t('connect.title', { name: entry.name }) : t('connect.titleAny')}
      description={t('connect.text')}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          {found ? (
            <Button
              size="footer"
              look="primary"
              type="submit"
              form="connect"
              busy={adding}
              disabled={!name.trim()}
            >
              {t('connect.add')}
            </Button>
          ) : (
            <Button
              size="footer"
              look="primary"
              type="submit"
              form="connect"
              busy={busy}
              disabled={!text.trim()}
            >
              {t('connect.check')}
            </Button>
          )}
        </>
      }
    >
      <form
        id="connect"
        className={styles.fields}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (busy || adding) return
          if (!found) {
            if (text.trim()) check()
          } else if (name.trim()) void add()
        }}
      >
        {fields}
        {found && (
          <>
            <TextField
              label={t('apps.name')}
              value={name}
              maxLength={60}
              error={name.trim() || !entry ? undefined : t('apps.nameMissing')}
              onChange={(event) => {
                setName(event.target.value)
              }}
            />
            {!entry && (
              <Select<Category>
                label={t('apps.category')}
                value={category}
                onChange={setCategory}
                options={categoryIds.map((value) => ({ value, label: t(`category.${value}`) }))}
              />
            )}
            <Select
              label={t('apps.access')}
              help={t('apps.accessHelp')}
              value={access}
              onChange={setAccess}
              options={[
                ...(['admins', 'members', 'everyone'] as const).map((value) => ({
                  value: value,
                  label: t(`apps.accesses.${value}`),
                })),
                ...groups.map((group) => ({
                  value: `group:${group.id}`,
                  label: t('appSettings.group', { group: group.name }),
                })),
              ]}
            />
            <div className={styles.check}>
              <Row
                title={t('apps.embed')}
                description={t(found.embeddable ? 'apps.embedText' : 'apps.embedRefused')}
                end={
                  <Switch
                    label={t('apps.embed')}
                    checked={embed}
                    disabled={!found.embeddable}
                    onChange={setWish}
                  />
                }
              />
            </div>
          </>
        )}
      </form>
    </Sheet>
  )
}
