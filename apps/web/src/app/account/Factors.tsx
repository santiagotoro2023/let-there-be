import { brand } from '@let-there-be/shared'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { call } from '../../server/api'
import { Button, Checkbox, copyText, QrCode, SkeletonRows, TextField, toast } from '../../ui'
import { useProblems } from '../problems'
import styles from './account.module.css'

/** Asks the server once, also when React builds the page twice. */
function useOnce<Value>(ask: () => Promise<Value>, onProblem: (error: unknown) => void) {
  const [value, setValue] = useState<Value>()
  useEffect(() => {
    let gone = false
    // After the first build, so that a page thrown away at once asks nothing.
    const timer = setTimeout(() => {
      ask().then(
        (next) => {
          if (!gone) setValue(next)
        },
        (error: unknown) => {
          if (!gone) onProblem(error)
        },
      )
    })
    return () => {
      gone = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once means once
  }, [])
  return value
}

/** The QR code and the first code from the app. `onRight` once the server has accepted it. */
export function AuthenticatorApp({ onRight }: { onRight: () => void }) {
  const { t } = useTranslation()
  const { say } = useProblems()
  const [error, setError] = useState<string>()
  const [code, setCode] = useState('')
  const app = useOnce(
    () => call<{ key: string; address: string }>('POST', '/me/app'),
    (problem) => {
      toast.failed(t('account.appFailed'), say(problem))
    },
  )
  if (!app) return <SkeletonRows rows={2} />
  return (
    <div className={styles.app}>
      <QrCode text={app.address} label={t('setup.factor.qr')} />
      <div className={styles.fields}>
        <TextField
          label={t('setup.factor.key')}
          help={t('setup.factor.keyHelp')}
          code
          readOnly
          value={app.key.replaceAll(/(.{4})(?=.)/g, '$1 ')}
        />
        <TextField
          label={t('signIn.code')}
          help={t('setup.factor.codeHelp')}
          code
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          error={error}
          onChange={(event) => {
            const { value } = event.target
            setCode(value)
            setError(undefined)
            if (!/^\d{6}$/.test(value.trim())) return
            call('POST', '/me/app/code', { code: value.trim() }).then(
              onRight,
              (problem: unknown) => {
                setError(say(problem, { wrong: t('signIn.codeWrong') }))
              },
            )
          }}
        />
      </div>
    </div>
  )
}

/** Makes ten new ones. The old ones stop working. */
export function RecoveryCodes({
  saved,
  onSaved,
}: {
  saved: boolean
  onSaved: (on: boolean) => void
}) {
  const { t } = useTranslation()
  const { say } = useProblems()
  const made = useOnce(
    () => call<{ codes: string[] }>('POST', '/me/recovery-codes'),
    (problem) => {
      toast.failed(t('account.codesFailed'), say(problem))
    },
  )
  if (!made) return <SkeletonRows rows={2} />
  const { codes } = made
  const text = codes.join('\n')
  return (
    <>
      <p className={styles.why}>{t('setup.factor.recovery')}</p>
      <ul className={styles.codes} aria-label={t('setup.factor.recoveryCodes')}>
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className={styles.inline}>
        <Button
          icon="copy"
          onClick={() => {
            copyText(text).then(
              () => {
                toast.done(t('setup.factor.copied'))
              },
              () => {
                toast.failed(t('ui.notCopied'), t('ui.notCopiedText'))
              },
            )
          }}
        >
          {t('setup.factor.copy')}
        </Button>
        <Button
          icon="download"
          onClick={() => {
            const link = document.createElement('a')
            link.href = URL.createObjectURL(new Blob([`${text}\n`], { type: 'text/plain' }))
            link.download = `${brand.id}-${t('setup.factor.file')}.txt`
            link.click()
            URL.revokeObjectURL(link.href)
          }}
        >
          {t('setup.factor.download')}
        </Button>
      </div>
      <Checkbox label={t('setup.factor.saved')} checked={saved} onChange={onSaved} />
    </>
  )
}
