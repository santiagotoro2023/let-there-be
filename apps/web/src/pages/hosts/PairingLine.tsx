import type { NewPairing, Pairing } from '@let-there-be/shared'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { call } from '../../server/api'
import { askAgain, useServer } from '../../server/queries'
import { Button, copyText, Notice, Spinner, toast } from '../../ui'
import styles from './hosts.module.css'

/** One line for the shell of another machine. It waits until that one has answered. */
export function PairingLine({
  id,
  wanted,
  how,
  waiting,
  onRenew,
  onJoined,
}: {
  id: string
  wanted: NewPairing
  how: readonly string[]
  waiting: string
  onRenew: (id: string) => void
  /** Stays the same function, so that it is called once. */
  onJoined: (app: string) => void
}) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const from = useServer<Pairing>(`/hosts/pairings/${id}`, { every: 2 })
  const [renewing, setRenewing] = useState(false)
  const app = from.data?.app ?? undefined
  useEffect(() => {
    if (!app) return
    void askAgain('/apps').then(() => {
      onJoined(app)
    })
  }, [app, onJoined])
  const renew = async () => {
    setRenewing(true)
    await attempt(t('hostGuide.noLine'), async () => {
      onRenew((await call<Pairing>('POST', '/hosts/pairings', wanted)).id)
    })
    setRenewing(false)
  }
  // It is gone half an hour later, or after a restart of ours.
  if (from.isError) {
    return (
      <Notice
        title={t('hostGuide.line.over')}
        text={t('hostGuide.line.overText')}
        actions={
          <Button size="small" busy={renewing} onClick={() => void renew()}>
            {t('hostGuide.line.renew')}
          </Button>
        }
      />
    )
  }
  return (
    <Loaded from={from} rows={2}>
      {({ line }) => (
        <>
          <ol className={styles.how}>
            {how.map((one) => (
              <li key={one}>{one}</li>
            ))}
          </ol>
          <div className={styles.line}>
            <code tabIndex={0} aria-label={t('hostGuide.line.label')}>
              {line}
            </code>
            <Button
              look="primary"
              icon="copy"
              onClick={() => {
                copyText(line).then(
                  () => {
                    toast.done(t('hostGuide.line.copied'))
                  },
                  () => {
                    toast.failed(t('ui.notCopied'), t('ui.notCopiedText'))
                  },
                )
              }}
            >
              {t('hostGuide.line.copy')}
            </Button>
          </div>
          <p className={styles.waiting} role="status">
            <Spinner />
            {waiting}
          </p>
        </>
      )}
    </Loaded>
  )
}
