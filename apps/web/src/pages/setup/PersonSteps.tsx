import type { SessionState } from '@let-there-be/shared'
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AuthenticatorApp, RecoveryCodes } from '../../app/account/Factors'
import { isGoodPassword, PasswordField } from '../../app/account/PasswordField'
import { deviceName } from '../../app/device'
import { setPreferences, usePreferences } from '../../app/preferences'
import { useProblems } from '../../app/problems'
import { loadSession, signOut, takeSession, useSession } from '../../app/session'
import { changeSetup, useSetup } from '../../sample/setup'
import { call, refusal } from '../../server/api'
import { cx, Notice, TextField } from '../../ui'
import { AccentChoice, BackgroundChoice, LookPresets } from '../settings/LookChoices'
import { Choices } from './Choices'
import styles from './setup.module.css'
import { SetupFrame } from './SetupFrame'

export function LanguageStep() {
  const { t } = useTranslation()
  const { say } = useProblems()
  const { language } = usePreferences()
  const isNew = useSession()?.state === 'setup'
  const [entered, setEntered] = useState(!isNew)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string>()
  useEffect(() => {
    if (!isNew) return
    // Once it was right, nobody has to type it again.
    call<{ codeEntered: boolean }>('GET', '/setup').then(
      ({ codeEntered }) => {
        setEntered(codeEntered)
      },
      () => undefined,
    )
  }, [isNew])
  return (
    <SetupFrame
      step="language"
      title={t('setup.language.title')}
      why={t('setup.language.why')}
      onNext={async () => {
        if (entered) return true
        try {
          await call('POST', '/setup/code', { code })
          return true
        } catch (problem) {
          const wrong = refusal(problem)?.code === 'wrong'
          setError(wrong ? t('setup.language.codeWrong') : say(problem))
          return false
        }
      }}
    >
      <Choices
        two
        label={t('appearance.language')}
        value={language}
        onChange={(next) => {
          setPreferences({ language: next })
        }}
        options={[
          { value: 'en', title: 'English' },
          { value: 'de', title: 'Deutsch' },
        ]}
      />
      {!entered && (
        <TextField
          label={t('setup.language.code')}
          help={t('setup.language.codeHelp')}
          code
          autoComplete="off"
          spellCheck={false}
          value={code}
          error={error}
          onChange={(event) => {
            setCode(event.target.value)
            setError(undefined)
          }}
        />
      )}
    </SetupFrame>
  )
}

export function AccountStep() {
  const { t } = useTranslation()
  const { say } = useProblems()
  const navigate = useNavigate()
  const { language } = usePreferences()
  const { invitation } = useSetup()
  const session = useSession()
  const me = session && 'me' in session ? session.me : undefined
  const [name, setName] = useState(me?.displayName ?? invitation?.name ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string>()

  // Somebody came back to this step. The account stands.
  if (me) {
    return (
      <SetupFrame step="account" title={t('setup.account.title')} why={t('setup.account.kept')}>
        <TextField label={t('signIn.name')} readOnly value={me.displayName} />
      </SetupFrame>
    )
  }
  return (
    <SetupFrame
      step="account"
      title={t(invitation?.back ? 'setup.account.backTitle' : 'setup.account.title')}
      why={t(
        invitation
          ? invitation.back
            ? 'setup.account.whyBack'
            : 'setup.account.whyInvited'
          : 'setup.account.why',
      )}
      disabled={!name.trim() || !isGoodPassword(password, name)}
      onNext={async () => {
        const account = { name, password, language }
        try {
          const next = invitation
            ? await call<SessionState>('POST', '/invitation/accept', {
                ...account,
                token: invitation.token,
              })
            : await call<SessionState>('POST', '/setup/owner', account)
          takeSession(next)
          return true
        } catch (problem) {
          const refused = refusal(problem)
          if (!invitation && refused?.code === 'forbidden') {
            // The setup code was entered too long ago, or in another browser.
            changeSetup({ reached: 0 })
            void navigate({ to: '/setup/$step', params: { step: 'language' } })
          } else if (invitation && refused?.code === 'not_found') {
            setError(t('invitation.gone'))
          } else setError(say(problem))
          return false
        }
      }}
    >
      <TextField
        label={t('signIn.name')}
        autoComplete="username"
        value={name}
        error={error}
        onChange={(event) => {
          setName(event.target.value)
          setError(undefined)
        }}
      />
      <PasswordField value={password} name={name} onChange={setPassword} />
    </SetupFrame>
  )
}

export function FactorStep() {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { mode } = useSetup()
  const session = useSession()
  const possible = session?.passkeys ?? false
  const factors = session && 'me' in session ? session.me.factors : undefined
  const before = factors?.app ? 'code' : factors?.passkeys ? 'passkey' : undefined
  const forced = session?.state === 'factor'
  const [way, setWay] = useState<'passkey' | 'code'>(before ?? (possible ? 'passkey' : 'code'))
  const [proven, setProven] = useState(Boolean(before))
  const [saved, setSaved] = useState(false)
  // Whoever comes back after they were done has saved them already.
  const done = Boolean(before) && !forced
  return (
    <SetupFrame
      step="factor"
      title={t('setup.factor.title')}
      why={t(forced && mode === 'later' ? 'setup.factor.whyNow' : 'setup.factor.why')}
      skip={!forced && !proven}
      {...(forced && mode === 'later' && { leave: { label: t('account.signOut'), go: signOut } })}
      {...(way === 'passkey' && !proven
        ? { next: t('setup.factor.makePasskey') }
        : { disabled: !proven || (!done && !saved) })}
      onNext={async () => {
        if (!proven) {
          const worked = await attempt(t('account.passkeyFailed'), async () => {
            const { makePasskey } = await import('../../server/passkeys')
            await makePasskey(deviceName(navigator.userAgent) || t('setup.factor.passkey'))
          })
          setProven(worked)
          return false
        }
        if (done) return true
        return attempt(t('account.factorFailed'), async () => {
          await call('POST', '/me/enrolled')
          await loadSession()
        })
      }}
    >
      {proven ? (
        <>
          <Notice title={t(`setup.factor.done.${way}`)} text={t('setup.factor.doneText')} />
          {!done && <RecoveryCodes saved={saved} onSaved={setSaved} />}
        </>
      ) : (
        <>
          <Choices
            label={t('setup.factor.title')}
            value={way}
            onChange={setWay}
            options={[
              {
                value: 'passkey',
                title: t('setup.factor.passkey'),
                text: possible ? t('setup.factor.passkeyText') : t('setup.factor.noPasskey'),
                disabled: !possible,
              },
              { value: 'code', title: t('setup.factor.app'), text: t('setup.factor.appText') },
            ]}
          />
          {way === 'code' && (
            <AuthenticatorApp
              onRight={() => {
                setProven(true)
              }}
            />
          )}
          {!forced && <p className={styles.text}>{t('setup.factor.without')}</p>}
        </>
      )}
    </SetupFrame>
  )
}

export function LookStep() {
  const { t } = useTranslation()
  return (
    <SetupFrame step="look" title={t('setup.look.title')} why={t('setup.look.why')} skip>
      <LookPresets />
      <div className={cx(styles.fields, styles.looks)}>
        <h2 className={styles.name}>{t('appearance.accent')}</h2>
        <AccentChoice />
        <h2 className={styles.name}>{t('appearance.background')}</h2>
        <BackgroundChoice />
      </div>
    </SetupFrame>
  )
}
