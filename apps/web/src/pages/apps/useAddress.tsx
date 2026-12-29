import type { CheckedAddress } from '@let-there-be/shared'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { useLocale } from '../../i18n/format'
import { call, refusal } from '../../server/api'
import { Notice, Row, Switch, TextField } from '../../ui'
import styles from './apps.module.css'

/** Asks for an address, looks at it, and lets an admin confirm a certificate nobody vouches for. */
export function useAddress(
  before = '',
  /** From the catalogue: what this app is called, and where it answers unless somebody changed it. */
  usual?: { name: string; port: number },
): {
  fields: ReactNode
  text: string
  busy: boolean
  /** Undefined until it has answered and its certificate is all right. */
  found: { address: string; fingerprint: string | null; embeddable: boolean } | undefined
  check: () => void
  /** For what is only noticed when it is saved. */
  refuse: (sentence: string) => void
} {
  const { t } = useTranslation()
  const { say } = useProblems()
  const locale = useLocale()
  const [text, setText] = useState(before)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [seen, setSeen] = useState<CheckedAddress>()
  const [trusted, setTrusted] = useState(false)

  const ask = async (address: string, fingerprint?: string): Promise<boolean> => {
    setBusy(true)
    setError(undefined)
    try {
      const body = { address, ...(fingerprint && { fingerprint }) }
      setSeen(await call<CheckedAddress>('POST', '/apps/check', body))
      return true
    } catch (problem) {
      const code = refusal(problem)?.code
      setSeen(undefined)
      setError(
        code === 'unreachable' || code === 'timeout'
          ? t('connect.silent', { host: address.replace(/^https?:\/\//, '').split('/')[0] })
          : say(problem, { invalid: t('connect.wrong') }),
      )
      return false
    } finally {
      setBusy(false)
    }
  }

  const certificate = seen?.certificate
  const unknown = certificate && !certificate.trusted ? certificate : undefined
  const found =
    seen && (!unknown || trusted) && seen.embeddable !== null
      ? {
          address: seen.address,
          fingerprint: unknown?.fingerprint ?? null,
          embeddable: seen.embeddable,
        }
      : undefined

  const fields = (
    <>
      <TextField
        label={t('connect.address')}
        help={usual ? t('connect.addressPort', usual) : t('connect.addressHelp')}
        placeholder={`10.0.0.12:${String(usual?.port ?? 8096)}`}
        code
        autoComplete="off"
        spellCheck={false}
        value={text}
        error={error}
        onChange={(event) => {
          setText(event.target.value)
          setSeen(undefined)
          setTrusted(false)
          setError(undefined)
        }}
      />
      {seen?.address.startsWith('http:') && (
        <Notice title={t('connect.plain')} text={t('connect.plainText')} />
      )}
      {unknown && (
        <div className={styles.check}>
          <Row
            title={t('connect.certificate')}
            description={t('connect.certificateText')}
            end={
              <Switch
                label={t('connect.trust')}
                checked={trusted}
                onChange={(next) => {
                  setTrusted(next)
                  // Only now may the page behind it be looked at.
                  if (next) {
                    void ask(seen?.address ?? text, unknown.fingerprint).then((answered) => {
                      if (!answered) setTrusted(false)
                    })
                  }
                }}
              />
            }
          />
          <p className={styles.fingerprint}>{unknown.fingerprint}</p>
          <p className={styles.issued}>
            {t('connect.issued', {
              name: unknown.subject || t('state.unknown'),
              date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
                new Date(unknown.validTo),
              ),
            })}
          </p>
        </div>
      )}
    </>
  )
  return {
    ...{ fields, text, busy, found },
    check: () => void ask(text.trim()),
    refuse: setError,
  }
}
