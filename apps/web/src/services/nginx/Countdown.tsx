import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { countdownSeconds, keep, rollBack, useChange } from '../../sample/sites'
import { Button, toast } from '../../ui'
import styles from './nginx.module.css'

/** Seconds that are left, counted from the clock and not from the ticks. */
function useSecondsLeft(until: number | undefined): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (until === undefined) return
    const tick = () => {
      setNow(Date.now())
    }
    tick()
    const ticking = window.setInterval(tick, 250)
    return () => {
      window.clearInterval(ticking)
    }
  }, [until])
  if (until === undefined) return 0
  return Math.min(countdownSeconds, Math.max(0, Math.ceil((until - now) / 1000)))
}

/** Says it on whichever page somebody is when the time ran out or they went back. */
export function useRollbackNews(): void {
  const { t } = useTranslation()
  const change = useChange()
  const before = useRef(change?.phase)
  useEffect(() => {
    if (before.current === 'countdown' && change?.phase === 'rolledBack') {
      toast.done(t('sites.wentBack', { name: change.id }))
    }
    before.current = change?.phase
  }, [change, t])
}

/** Over every page until it is answered. Doing nothing means going back. */
export function Countdown() {
  const { t } = useTranslation()
  const change = useChange()
  const left = useSecondsLeft(change?.until)
  if (change?.phase !== 'countdown') return null
  return (
    <div className={styles.countdown} role="alertdialog" aria-label={t('sites.keepAsk')}>
      <span
        className={styles.rest}
        style={{ width: `${String((left / countdownSeconds) * 100)}%` }}
      />
      <p className={styles.question}>
        <strong>{change.id}</strong>{' '}
        <span aria-hidden="true">{t('sites.countdown', { n: left })}</span>
        {/* Read out once and not every second. */}
        <span className="visuallyHidden">{t('sites.countdown', { n: countdownSeconds })}</span>
      </p>
      <Button size="small" onClick={rollBack}>
        {t('sites.rollBack')}
      </Button>
      <Button
        size="small"
        look="primary"
        onClick={() => {
          keep()
          toast.done(t('sites.kept', { name: change.id }))
        }}
      >
        {t('sites.keep')}
      </Button>
    </div>
  )
}
