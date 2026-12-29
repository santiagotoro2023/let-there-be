import type { OwnFactors, OwnSession } from '@let-there-be/shared'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AuthenticatorApp, RecoveryCodes } from '../../app/account/Factors'
import { isGoodPassword, PasswordField } from '../../app/account/PasswordField'
import { deviceName } from '../../app/device'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { loadSession, signOut, useSession, useViewer } from '../../app/session'
import { Stage } from '../../app/shell'
import { agoIn, useLocale } from '../../i18n/format'
import { call } from '../../server/api'
import { askAgain, useServer } from '../../server/queries'
import { Button, Card, Dialog, Row, Section, Status, toast } from '../../ui'
import { goToProvider } from '../setup/provider'
import { minutesSince, useNames } from './people'

function PasswordDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { me } = useViewer()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('account.newPassword')}
      description={t('account.newPasswordText')}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            size="footer"
            look="primary"
            type="submit"
            form="password"
            busy={busy}
            disabled={!isGoodPassword(password, me.displayName)}
          >
            {t('account.changePassword')}
          </Button>
        </>
      }
    >
      <form
        id="password"
        onSubmit={(event) => {
          event.preventDefault()
          setBusy(true)
          void attempt(t('account.passwordFailed'), async () => {
            await call('POST', '/me/password', { password })
            await loadSession()
            await askAgain('/me/sessions')
          }).then((worked) => {
            setBusy(false)
            if (!worked) return
            onClose()
            toast.done(t('account.passwordChanged'), {
              description: t('account.passwordChangedText'),
            })
          })
        }}
      >
        <PasswordField value={password} name={me.displayName} onChange={setPassword} />
      </form>
    </Dialog>
  )
}

function AppDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('setup.factor.app')}
      description={t('account.appText')}
      actions={
        <Button size="footer" onClick={onClose}>
          {t('ui.cancel')}
        </Button>
      }
    >
      <AuthenticatorApp
        onRight={() => {
          onClose()
          toast.done(t('setup.factor.done.code'))
          void Promise.all([loadSession(), askAgain('/me/factors')])
        }}
      />
    </Dialog>
  )
}

function CodesDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const [saved, setSaved] = useState(false)
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('setup.factor.recoveryCodes')}
      description={t('account.newCodesText')}
      actions={
        <Button
          size="footer"
          look="primary"
          disabled={!saved}
          onClick={() => {
            onClose()
            void Promise.all([loadSession(), askAgain('/me/factors')])
          }}
        >
          {t('home.done')}
        </Button>
      }
    >
      <RecoveryCodes saved={saved} onSaved={setSaved} />
    </Dialog>
  )
}

function Factors({ app, passkeys, recoveryCodes, password }: OwnFactors & { password: ReactNode }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { attempt } = useProblems()
  const possible = useSession()?.passkeys ?? false
  const [asking, setAsking] = useState<'app' | 'codes'>()
  const renew = () => Promise.all([loadSession(), askAgain('/me/factors')])
  const remove = (path: string) =>
    void attempt(t('account.notRemoved'), async () => {
      await call('DELETE', path)
      await renew()
      toast.done(t('account.removed'))
    })
  return (
    <>
      <Card>
        {password}
        {passkeys.map(({ id, name, lastUsedAt, createdAt }) => (
          <Row
            key={id}
            icon="key"
            title={name}
            description={
              lastUsedAt
                ? t('account.lastUsed', { time: agoIn(locale, minutesSince(lastUsedAt)) })
                : t('account.made', { time: agoIn(locale, minutesSince(createdAt)) })
            }
            end={
              <Button
                size="small"
                aria-label={t('account.removeNamed', { name })}
                onClick={() => {
                  remove(`/me/passkeys/${encodeURIComponent(id)}`)
                }}
              >
                {t('ui.remove')}
              </Button>
            }
          />
        ))}
        <Row
          icon="key"
          title={t('account.addPasskey')}
          description={t(possible ? 'setup.factor.passkeyText' : 'setup.factor.noPasskey')}
          end={
            <Button
              size="small"
              disabled={!possible}
              onClick={() =>
                void attempt(t('account.passkeyFailed'), async () => {
                  const { makePasskey } = await import('../../server/passkeys')
                  await makePasskey(deviceName(navigator.userAgent) || t('setup.factor.passkey'))
                  await renew()
                  toast.done(t('setup.factor.done.passkey'))
                })
              }
            >
              {t('account.add')}
            </Button>
          }
        />
        <Row
          icon="grid-3x3"
          title={t('setup.factor.app')}
          description={t(app ? 'account.appThere' : 'setup.factor.appText')}
          end={
            app ? (
              <Button
                size="small"
                aria-label={t('account.removeNamed', { name: t('setup.factor.app') })}
                onClick={() => {
                  remove('/me/app')
                }}
              >
                {t('ui.remove')}
              </Button>
            ) : (
              <Button
                size="small"
                aria-label={t('account.addApp')}
                onClick={() => {
                  setAsking('app')
                }}
              >
                {t('account.add')}
              </Button>
            )
          }
        />
        <Row
          icon="bulletlist"
          title={t('setup.factor.recoveryCodes')}
          description={t('account.codesLeft', { count: recoveryCodes })}
          end={
            <Button
              size="small"
              disabled={!app && passkeys.length === 0}
              onClick={() => {
                setAsking('codes')
              }}
            >
              {t('account.newCodes')}
            </Button>
          }
        />
      </Card>
      {asking === 'app' && (
        <AppDialog
          onClose={() => {
            setAsking(undefined)
          }}
        />
      )}
      {asking === 'codes' && (
        <CodesDialog
          onClose={() => {
            setAsking(undefined)
          }}
        />
      )}
    </>
  )
}

function Devices({ sessions }: { sessions: readonly OwnSession[] }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { attempt } = useProblems()
  const end = (path: string) =>
    void attempt(t('account.notSignedOut'), async () => {
      await call('DELETE', path)
      await askAgain('/me/sessions')
      toast.done(t('account.deviceOut'))
    })
  return (
    <Card>
      {sessions.map(({ id, device, address, lastUsedAt, current }) => {
        const name = deviceName(device) || t('account.unknownDevice')
        return (
          <Row
            key={id}
            icon="monitor"
            title={name}
            description={
              current
                ? address
                : `${address}, ${t('account.lastUsed', { time: agoIn(locale, minutesSince(lastUsedAt)) })}`
            }
            end={
              current ? (
                <Status tone="ok" word={t('account.thisDevice')} />
              ) : (
                <Button
                  size="small"
                  aria-label={t('account.signOutNamed', { name })}
                  onClick={() => {
                    end(`/me/sessions/${id}`)
                  }}
                >
                  {t('account.signOut')}
                </Button>
              )
            }
          />
        )
      })}
      {sessions.length > 1 && (
        <Row
          title={t('account.others')}
          description={t('account.othersText')}
          end={
            <Button
              size="small"
              onClick={() => {
                end('/me/sessions')
              }}
            >
              {t('account.signOutOthers')}
            </Button>
          }
        />
      )}
    </Card>
  )
}

function Providers({
  providers,
  links,
}: {
  providers: readonly { id: string; name: string }[]
  links: readonly { id: string }[]
}) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  return (
    <Card>
      {providers.map(({ id, name }) => {
        const linked = links.some((one) => one.id === id)
        return (
          <Row
            key={id}
            icon="link"
            title={name}
            description={t(linked ? 'account.linked' : 'account.notLinked')}
            end={
              <Button
                size="small"
                aria-label={t(linked ? 'account.unlinkNamed' : 'account.linkNamed', { name })}
                onClick={() =>
                  void attempt(t('account.linkFailed'), async () => {
                    if (!linked) {
                      await goToProvider('link', id)
                      return
                    }
                    await call('DELETE', `/me/links/${id}`)
                    await askAgain('/me/links')
                  })
                }
              >
                {t(linked ? 'account.unlink' : 'account.link')}
              </Button>
            }
          />
        )
      })}
    </Card>
  )
}

/** Everything about how I sign in, on one page (docs/SCREENS.md section 9). */
export function AccountPage() {
  const { t } = useTranslation()
  const { me } = useViewer()
  const { roleName } = useNames()
  const { attempt } = useProblems()
  const factors = useServer<OwnFactors>('/me/factors')
  const sessions = useServer<{ sessions: OwnSession[] }>('/me/sessions')
  const providers = useServer<{ providers: { id: string; name: string }[] }>('/sso').data?.providers
  const links = useServer<{ links: { id: string }[] }>('/me/links').data?.links
  const [changing, setChanging] = useState(false)
  const password = (
    <Row
      icon="lock"
      title={t('signIn.password')}
      description={t(me.hasPassword ? 'account.passwordSet' : 'account.passwordMissing')}
      end={
        <Button
          size="small"
          onClick={() => {
            setChanging(true)
          }}
        >
          {t(me.hasPassword ? 'account.changePassword' : 'account.setPassword')}
        </Button>
      }
    />
  )
  return (
    <Stage
      width="settings"
      title={t('account.title')}
      description={`${me.displayName}, ${roleName(me.role)}`}
      actions={
        <Button icon="logout" onClick={() => void attempt(t('account.notSignedOut'), signOut)}>
          {t('account.signOut')}
        </Button>
      }
    >
      <Section title={t('account.ways')} description={t('setup.factor.why')}>
        <Loaded from={factors}>{(data) => <Factors {...data} password={password} />}</Loaded>
      </Section>
      {providers && providers.length > 0 && links && (
        <Section title={t('account.providers')} description={t('account.providersText')}>
          <Providers providers={providers} links={links} />
        </Section>
      )}
      <Section title={t('account.devices')} description={t('account.devicesText')}>
        <Loaded from={sessions}>{(data) => <Devices {...data} />}</Loaded>
      </Section>
      {changing && (
        <PasswordDialog
          onClose={() => {
            setChanging(false)
          }}
        />
      )}
    </Stage>
  )
}
