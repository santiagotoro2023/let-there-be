import { Meter as Base } from '@base-ui/react/meter'
import { Progress as BaseProgress } from '@base-ui/react/progress'
import type { ReactNode } from 'react'
import { cx } from './cx'
import styles from './Status.module.css'

export type Tone = 'ok' | 'warn' | 'bad' | 'idle'

/** The word is always there: colour never stands alone. `filled` only on detail pages. */
export function Status({ tone, word, filled }: { tone: Tone; word: string; filled?: boolean }) {
  return (
    <span className={cx(styles.status, tone !== 'idle' && styles[tone], filled && styles.filled)}>
      <span className={styles.dot} aria-hidden="true" />
      {word}
    </span>
  )
}

interface MeterProps {
  label: string
  value: number
  max: number
  /** The number in words, for example "5.2 of 8 GiB". */
  amount: string
  /** Says what the yellow or red means, and what to do. Only shown then. */
  note?: ReactNode
}

/** How full something is. Yellow from 80%, red from 95%. */
export function Meter({ label, value, max, amount, note }: MeterProps) {
  const share = max > 0 ? Math.min(1, value / max) : 0
  const tone = share >= 0.95 ? styles.bad : share >= 0.8 ? styles.warn : undefined
  return (
    <div>
      <Base.Root className={styles.meter} value={value} max={max} getAriaValueText={() => amount}>
        <Base.Label>{label}</Base.Label>
        <span className={styles.amount}>{amount}</span>
        <Base.Track className={styles.track}>
          <Base.Indicator className={cx(styles.fill, tone)} />
        </Base.Track>
      </Base.Root>
      {tone && note && <p className={styles.note}>{note}</p>}
    </div>
  )
}

/** How far something is. Unlike a meter it is good when it is full. */
export function Progress({ label, value, max, amount }: Omit<MeterProps, 'note'>) {
  return (
    <BaseProgress.Root
      className={styles.meter}
      value={max > 0 ? Math.min(100, (value / max) * 100) : 0}
      getAriaValueText={() => amount}
    >
      <BaseProgress.Label>{label}</BaseProgress.Label>
      <span className={styles.amount}>{amount}</span>
      <BaseProgress.Track className={styles.track}>
        <BaseProgress.Indicator className={styles.fill} />
      </BaseProgress.Track>
    </BaseProgress.Root>
  )
}
