import type { SessionState } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { call, Cancelled } from '../../server/api'
import { Button, Dialog, TextField } from '../../ui'
import { useProblems } from '../problems'
import { takeSession, useSession } from '../session'

/** Loaded only when somebody uses one. */
const passkeys = () => import('../../server/passkeys')

/** Loaded by Proof.tsx when the server asks for it. */
export function ProofDialog({ onEnd }: { onEnd: (worked: boolean) => void }) {
  const { t } = useTranslation()
  const { say } = useProblems()
  const session = useSession()
  const [secret, setSecret] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const prove = async (how: () => Promise<SessionState>) => {
    setBusy(true)
    try {
      takeSession(await how())
      onEnd(true)
    } catch (problem) {
      if (!(problem instanceof Cancelled))
        setError(say(problem, byCode ? { wrong: t('signIn.codeWrong') } : {}))
    } finally {
      setBusy(false)
    }
  }
  if (session?.state !== 'signed_in' && session?.state !== 'factor') return null
  const { factors, hasPassword } = session.me
  const byKey = session.passkeys && factors.passkeys > 0
  /** The code is quicker to get at than a long password. */
  const byCode = factors.app
  const typed = byCode || hasPassword

  return (
    <Dialog
      open
      onClose={() => {
        onEnd(false)
      }}
      title={t('proof.title')}
      description={t(typed || byKey ? 'proof.text' : 'proof.none')}
      actions={
        <>
          <Button
            size="footer"
            onClick={() => {
              onEnd(false)
            }}
          >
            {t('ui.cancel')}
          </Button>
          {byKey && (
            <Button
              size="footer"
              icon="key"
              look={typed ? 'secondary' : 'primary'}
              onClick={() => void prove(async () => (await passkeys()).proveWithPasskey())}
            >
              {t('setup.factor.passkey')}
            </Button>
          )}
          {typed && (
            <Button
              size="footer"
              look="primary"
              type="submit"
              form="proof"
              busy={busy}
              disabled={!secret}
            >
              {t('proof.confirm')}
            </Button>
          )}
        </>
      }
    >
      {typed && (
        <form
          id="proof"
          onSubmit={(event) => {
            event.preventDefault()
            const proof = byCode ? { code: secret } : { password: secret }
            void prove(() => call<SessionState>('POST', '/session/proof', proof))
          }}
        >
          <TextField
            label={t(byCode ? 'signIn.code' : 'signIn.password')}
            {...(byCode
              ? { help: t('signIn.codeHelp'), code: true, autoComplete: 'one-time-code' }
              : { type: 'password', autoComplete: 'current-password' })}
            value={secret}
            error={error}
            onChange={(event) => {
              setSecret(event.target.value)
              setError(undefined)
            }}
          />
        </form>
      )}
    </Dialog>
  )
}
