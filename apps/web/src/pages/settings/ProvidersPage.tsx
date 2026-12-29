import type { IdentityProvider, Role } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { Stage } from '../../app/shell'
import { localeOf } from '../../i18n/format'
import { call, callConfirmed, Cancelled, refusal } from '../../server/api'
import { askAgain, useRoles, useServer } from '../../server/queries'
import {
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  copyText,
  Disclosure,
  EmptyState,
  IconButton,
  Notice,
  Row,
  Select,
  Sheet,
  TextField,
  toast,
} from '../../ui'
import { useNames } from './people'
import styles from './settings.module.css'

interface Seen {
  fingerprint: string
  subject: string
  validTo: string
}

/** Nobody may come in: the value that no role has. */
const refuse = ''

function ProviderSheet({
  provider,
  returnAddress,
  roles,
  onClose,
}: {
  /** Without one it adds a new one. */
  provider?: IdentityProvider
  returnAddress: string
  roles: readonly Role[]
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const { say } = useProblems()
  const { roleName } = useNames()
  const [name, setName] = useState(provider?.name ?? '')
  const [issuer, setIssuer] = useState(provider?.issuer ?? '')
  const [clientId, setClientId] = useState(provider?.clientId ?? '')
  const [clientSecret, setClientSecret] = useState('')
  const [secondFactor, setSecondFactor] = useState(provider?.secondFactor ?? false)
  const [newcomers, setNewcomers] = useState(provider?.newPeopleRoleId ?? refuse)
  const [claim, setClaim] = useState(provider?.groupsClaim ?? '')
  const [byGroup, setByGroup] = useState(provider?.roleByGroup ?? [])
  const [seen, setSeen] = useState<Seen>()
  const [compared, setCompared] = useState(false)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  // A machine never makes an owner.
  const options = roles
    .filter(({ base }) => base !== 'owner')
    .map((role) => ({ value: role.id, label: roleName(role) }))

  const save = async () => {
    setBusy(true)
    setError(undefined)
    const settings = {
      ...{ name, secondFactor },
      fingerprint: seen?.fingerprint ?? provider?.fingerprint ?? null,
      groupsClaim: claim.trim() || null,
      roleByGroup: byGroup.filter(({ group }) => group.trim()),
      newPeopleRoleId: newcomers === refuse ? null : newcomers,
      ...(clientSecret && { clientSecret }),
    }
    try {
      if (provider) await call('PATCH', `/identity-providers/${provider.id}`, settings)
      else
        await call('POST', '/identity-providers', { ...settings, issuer: issuer.trim(), clientId })
      await askAgain('/identity-providers', '/sso')
      onClose()
      toast.done(t('providers.saved', { name }))
    } catch (problem) {
      const code = refusal(problem)?.code
      if (code === 'certificate_unknown' || code === 'certificate_changed') {
        // Shown to compare, then confirmed once (docs/SECURITY.md section 8).
        await call<Seen>('POST', '/certificate', { address: issuer.trim() }).then(
          (found) => {
            setCompared(false)
            setSeen(found)
          },
          (second: unknown) => {
            setError(say(second))
          },
        )
      } else if (!(problem instanceof Cancelled)) setError(say(problem))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={provider ? provider.name : t('providers.add')}
      description={t('providers.sheetText')}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            size="footer"
            look="primary"
            busy={busy}
            disabled={!name.trim() || !issuer.trim() || !clientId.trim() || (seen && !compared)}
            onClick={() => void save()}
          >
            {t('providers.testAndSave')}
          </Button>
        </>
      }
    >
      <div className={styles.fields}>
        <div className={styles.link}>
          <TextField label={t('providers.returnAddress')} code readOnly value={returnAddress} />
          <Button
            icon="copy"
            onClick={() => {
              copyText(returnAddress).then(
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
        <TextField
          label={t('users.name')}
          help={t('providers.nameHelp')}
          value={name}
          onChange={(event) => {
            setName(event.target.value)
          }}
        />
        <TextField
          label={t('providers.issuer')}
          help={t(provider ? 'providers.fixed' : 'providers.issuerHelp')}
          code
          readOnly={Boolean(provider)}
          value={issuer}
          error={error}
          onChange={(event) => {
            setIssuer(event.target.value)
            setError(undefined)
            setSeen(undefined)
          }}
        />
        <TextField
          label={t('providers.clientId')}
          code
          readOnly={Boolean(provider)}
          value={clientId}
          onChange={(event) => {
            setClientId(event.target.value)
          }}
        />
        <TextField
          label={t('providers.secret')}
          help={t(provider?.hasSecret ? 'providers.secretKept' : 'providers.secretHelp')}
          type="password"
          autoComplete="off"
          value={clientSecret}
          onChange={(event) => {
            setClientSecret(event.target.value)
          }}
        />
        {seen && (
          <>
            <Notice
              title={t('providers.certificate')}
              text={t('providers.certificateText', {
                subject: seen.subject,
                date: new Intl.DateTimeFormat(localeOf(i18n.language), {
                  dateStyle: 'medium',
                }).format(new Date(seen.validTo)),
              })}
            />
            <p className={styles.print}>{seen.fingerprint}</p>
            <Checkbox label={t('providers.compared')} checked={compared} onChange={setCompared} />
          </>
        )}
        <Checkbox
          label={t('providers.asksTwice')}
          checked={secondFactor}
          onChange={setSecondFactor}
        />
        <Select
          label={t('providers.newcomers')}
          help={t('providers.newcomersHelp')}
          value={newcomers}
          onChange={setNewcomers}
          options={[{ value: refuse, label: t('providers.refuse') }, ...options]}
        />
        <Disclosure label={t('providers.byGroup')} open={byGroup.length > 0}>
          <div className={styles.fields}>
            <TextField
              label={t('providers.claim')}
              help={t('providers.claimHelp')}
              code
              value={claim}
              onChange={(event) => {
                setClaim(event.target.value)
              }}
            />
            {byGroup.map(({ group, roleId }, place) => {
              const change = (next: Partial<(typeof byGroup)[number]>) => {
                setByGroup(byGroup.map((one, at) => (at === place ? { ...one, ...next } : one)))
              }
              return (
                // Lines have no name of their own, and only their order counts.
                <div key={place} className={styles.link}>
                  <TextField
                    label={t('providers.group')}
                    value={group}
                    onChange={(event) => {
                      change({ group: event.target.value })
                    }}
                  />
                  <Select
                    label={t('users.role')}
                    value={roleId}
                    onChange={(next) => {
                      change({ roleId: next })
                    }}
                    options={options}
                  />
                  <IconButton
                    icon="close"
                    look="secondary"
                    label={t('account.removeNamed', { name: group || t('providers.group') })}
                    onClick={() => {
                      setByGroup(byGroup.filter((_, at) => at !== place))
                    }}
                  />
                </div>
              )
            })}
            <Button
              icon="plus"
              onClick={() => {
                setByGroup([...byGroup, { group: '', roleId: 'member' }])
              }}
            >
              {t('providers.addGroup')}
            </Button>
          </div>
        </Disclosure>
      </div>
    </Sheet>
  )
}

/** Sign-in with accounts from elsewhere (docs/SECURITY.md section 3). */
export function ProvidersPage() {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const roles = useRoles().data?.roles
  const view = useServer<{ providers: IdentityProvider[]; returnAddress: string }>(
    '/identity-providers',
  )
  const [open, setOpen] = useState<IdentityProvider | 'new'>()
  const [removing, setRemoving] = useState<IdentityProvider>()
  const add = (
    <Button
      look="primary"
      icon="plus"
      disabled={!roles || !view.data}
      onClick={() => {
        setOpen('new')
      }}
    >
      {t('providers.add')}
    </Button>
  )
  return (
    <Stage
      width="settings"
      title={t('settings.pages.providers')}
      description={t('providers.text')}
      actions={add}
    >
      <Loaded from={view}>
        {({ providers }) =>
          providers.length === 0 ? (
            <EmptyState title={t('providers.none')} text={t('providers.noneText')} />
          ) : (
            <Card>
              {providers.map((provider) => (
                <Row
                  key={provider.id}
                  icon="link"
                  title={provider.name}
                  description={<span className={styles.code}>{provider.issuer}</span>}
                  end={
                    <>
                      <Button
                        size="small"
                        aria-label={t('providers.edit', { name: provider.name })}
                        onClick={() => {
                          setOpen(provider)
                        }}
                      >
                        {t('networks.change')}
                      </Button>
                      <Button
                        size="small"
                        aria-label={t('account.removeNamed', { name: provider.name })}
                        onClick={() => {
                          setRemoving(provider)
                        }}
                      >
                        {t('ui.remove')}
                      </Button>
                    </>
                  }
                />
              ))}
            </Card>
          )
        }
      </Loaded>
      {open && roles && view.data && (
        <ProviderSheet
          {...(open !== 'new' && { provider: open })}
          returnAddress={view.data.returnAddress}
          roles={roles}
          onClose={() => {
            setOpen(undefined)
          }}
        />
      )}
      <ConfirmDialog
        open={removing !== undefined}
        onClose={() => {
          setRemoving(undefined)
        }}
        title={t('providers.removeTitle', { name: removing?.name ?? '' })}
        description={t('providers.removeText')}
        confirm={t('account.removeNamed', { name: removing?.name ?? '' })}
        destructive
        onConfirm={() => {
          const id = removing?.id ?? ''
          setRemoving(undefined)
          void attempt(t('account.notRemoved'), async () => {
            const deed = { action: 'provider.remove', object: id } as const
            await callConfirmed(deed, 'DELETE', `/identity-providers/${id}`)
            await askAgain('/identity-providers', '/sso')
            toast.done(t('account.removed'))
          })
        }}
      />
    </Stage>
  )
}
