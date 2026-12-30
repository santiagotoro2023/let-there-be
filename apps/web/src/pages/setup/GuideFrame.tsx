import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, cx } from '../../ui'
import { BareWindow } from './BareWindow'
import styles from './setup.module.css'

export interface GuideFrameProps {
  /** Which question this is. A new one begins with its first field. */
  step: string
  title: string
  why?: string | undefined
  /** Above the question: where somebody is. */
  head?: ReactNode
  next?: string | undefined
  disabled?: boolean | undefined
  busy?: boolean | undefined
  /** At the left of the buttons. */
  back?: ReactNode
  /** Beside the main button. */
  aside?: ReactNode
  /** Meanwhile the button waits. Without it there is none. */
  onNext?: () => void | Promise<void>
  children?: ReactNode
}

/** One question on a page of its own (docs/FIRST-RUN.md section 1). */
export function GuideFrame(props: GuideFrameProps) {
  const { step, title, why, head, next, disabled, busy, back, aside, onNext, children } = props
  const { t } = useTranslation()
  const [waits, setWaits] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  // The button may have to wait for what the page is about.
  const waiting = Boolean(disabled) || Boolean(busy)
  const focused = useRef<string>(undefined)
  useEffect(() => {
    const now = document.activeElement
    // Whoever is somewhere in the page already stays there.
    if (focused.current === step && now !== form.current && now !== document.body) return
    focused.current = step
    // Enter goes on, also on a page without a field.
    const first = form.current?.querySelector<HTMLElement>(
      'input:not([readonly], [type="radio"], [type="checkbox"], [aria-hidden="true"]), button[type="submit"]:not([disabled])',
    )
    ;(first ?? form.current)?.focus()
  }, [step, waiting])
  return (
    <BareWindow title={title} head={head}>
      <form
        ref={form}
        className={styles.form}
        aria-labelledby="title"
        aria-describedby={why && 'why'}
        tabIndex={-1}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (!onNext || disabled || busy || waits) return
          setWaits(true)
          void Promise.resolve(onNext()).finally(() => {
            setWaits(false)
          })
        }}
      >
        <div>
          <h1 id="title" className={styles.title}>
            {title}
          </h1>
          {why && (
            <p id="why" className={styles.why}>
              {why}
            </p>
          )}
        </div>
        {children}
        <div className={cx(styles.buttons, !onNext && styles.onlyBack)}>
          {back}
          {aside}
          {onNext && (
            <Button look="primary" type="submit" disabled={disabled ?? false} busy={busy ?? waits}>
              {next ?? t('setup.next')}
            </Button>
          )}
        </div>
      </form>
    </BareWindow>
  )
}
