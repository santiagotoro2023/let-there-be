import type { SessionState } from '@let-there-be/shared'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { signOut, takeSession, useSession } from '../../app/session'
import { call, Cancelled } from '../../server/api'
import { Button, TextField } from '../../ui'
import { BareWindow } from './BareWindow'
import { goToProvider } from './provider'
import styles from './setup.module.css'

export function SignInPage() {
  const { t } = useTranslation()
  const { say } = useProblems()
  const session = useSession()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [providers, setProviders] = useState<readonly { id: string; name: string }[]>([])
  /** Name and password were right, the code is missing. */
  const half = session?.state === 'code'

  useEffect(() => {
    call<{ providers: { id: string; name: string }[] }>('GET', '/sso').then(
      (found) => {
        setProviders(found.providers)
      },
      // Everybody can still sign in here.
      () => undefined,
    )
  }, [])

  const enter = async (how: () => Promise<SessionState>) => {
    setBusy(true)
    setError(undefined)
    try {
      // The gate leads on from here.
      takeSession(await how())
    } catch (problem) {
      if (!(problem instanceof Cancelled))
        setError(say(problem, { wrong: t(half ? 'signIn.codeWrong' : 'signIn.wrong') }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <BareWindow title={t('signIn.title')}>
      <form
        className={styles.form}
        aria-labelledby="title"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (half) void enter(() => call<SessionState>('POST', '/session/code', { code }))
          else void enter(() => call<SessionState>('POST', '/session', { name, password }))
        }}
      >
        <h1 id="title" className={styles.title}>
          {half ? t('signIn.codeTitle') : t('signIn.title')}
        </h1>
        {half ? (
          <>
            <TextField
              // The field appears because somebody pressed Enter: the next thing they type is the code.
              autoFocus
              label={t('signIn.code')}
              help={t('signIn.codeHelp')}
              code
              autoComplete="one-time-code"
              value={code}
              error={error}
              onChange={(event) => {
                setCode(event.target.value)
                setError(undefined)
              }}
            />
            <div className={styles.buttons}>
              <Button
                onClick={() => {
                  setPassword('')
                  setCode('')
                  setError(undefined)
                  void signOut()
                }}
              >
                {t('setup.back')}
              </Button>
              <Button look="primary" type="submit" busy={busy}>
                {t('signIn.enter')}
              </Button>
            </div>
          </>
        ) : (
          <>
            {session?.passkeys ? (
              <>
                <Button
                  look="primary"
                  icon="key"
                  onClick={() =>
                    void enter(async () => {
                      const { signInWithPasskey } = await import('../../server/passkeys')
                      return signInWithPasskey()
                    })
                  }
                >
                  {t('signIn.passkey')}
                </Button>
                <p className={styles.or}>{t('signIn.or')}</p>
              </>
            ) : (
              <p className={styles.why}>{t('signIn.noPasskey')}</p>
            )}
            <TextField
              label={t('signIn.name')}
              autoComplete="username"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
              }}
            />
            <TextField
              label={t('signIn.password')}
              type="password"
              autoComplete="current-password"
              value={password}
              error={error}
              onChange={(event) => {
                setPassword(event.target.value)
                setError(undefined)
              }}
            />
            <Button
              type="submit"
              look={session?.passkeys ? 'secondary' : 'primary'}
              busy={busy}
              disabled={!name.trim() || !password}
            >
              {t('signIn.enter')}
            </Button>
            {providers.map((provider) => (
              <Button
                key={provider.id}
                onClick={() => {
                  goToProvider('sign-in', provider.id).catch((problem: unknown) => {
                    setError(say(problem))
                  })
                }}
              >
                {t('signIn.with', { name: provider.name })}
              </Button>
            ))}
          </>
        )}
      </form>
    </BareWindow>
  )
}
