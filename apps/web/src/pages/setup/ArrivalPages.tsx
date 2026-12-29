import type { SessionState } from '@let-there-be/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { takeSession } from '../../app/session'
import { beginSetup } from '../../sample/setup'
import { call, refusal } from '../../server/api'
import { buttonClass, Spinner } from '../../ui'
import { BareWindow } from './BareWindow'
import styles from './setup.module.css'

function Arrival({ title, error }: { title: string; error: string | undefined }) {
  const { t } = useTranslation()
  return (
    <BareWindow title={title}>
      <div className={styles.form}>
        <h1 className={styles.title}>{title}</h1>
        {error ? (
          <>
            <p className={styles.why} role="alert">
              {error}
            </p>
            <Link to="/sign-in" className={buttonClass()}>
              {t('invitation.toSignIn')}
            </Link>
          </>
        ) : (
          <Spinner />
        )}
      </div>
    </BareWindow>
  )
}

/** What stands in the address is used once. React may build a page twice. */
const asked = new Map<string, Promise<unknown>>()
function once<Reply>(key: string, ask: () => Promise<Reply>): Promise<Reply> {
  const running = asked.get(key) ?? ask()
  asked.set(key, running)
  return running as Promise<Reply>
}

/** `/invitation#token`: the part behind the # never reaches a server or a log. */
export function InvitationPage() {
  const { t } = useTranslation()
  const { say } = useProblems()
  const navigate = useNavigate()
  const [token] = useState(() => window.location.hash.slice(1))
  const [error, setError] = useState<string>()
  useEffect(() => {
    once(token, () =>
      call<{ displayName: string; back: boolean }>('POST', '/invitation', { token }),
    ).then(
      ({ displayName, back }) => {
        beginSetup({ mode: 'invited', invitation: { token, name: displayName, back } })
        // Without the token in the history of the browser.
        void navigate({ to: '/setup/$step', params: { step: 'language' }, replace: true })
      },
      (problem: unknown) => {
        const code = refusal(problem)?.code
        const gone = code === 'not_found' || code === 'invalid'
        setError(gone ? t('invitation.gone') : say(problem))
      },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only for the token it came with
  }, [token])
  return <Arrival title={t('invitation.title')} error={error} />
}

/** Back from a sign-in provider, with its answer in the address. */
export function BackPage() {
  const { t } = useTranslation()
  const { say } = useProblems()
  const navigate = useNavigate()
  const [search] = useState(() => window.location.search)
  const [error, setError] = useState<string>()
  useEffect(() => {
    once(search, () =>
      call<{ purpose: string; session: SessionState }>('POST', '/sso/back', { search }),
    ).then(
      ({ purpose, session }) => {
        takeSession(session)
        if (purpose === 'sign-in') void navigate({ to: '/', replace: true })
        else {
          void navigate({ to: '/settings/$page', params: { page: 'account' }, replace: true })
        }
      },
      (problem: unknown) => {
        const { code, detail } = refusal(problem) ?? {}
        setError(code === 'wrong' && !detail ? t('signIn.providerFailed') : say(problem))
      },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only for the answer it came with
  }, [search])
  return <Arrival title={t('signIn.title')} error={error} />
}
