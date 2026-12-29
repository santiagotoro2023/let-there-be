import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { startTour } from '../../app/tour/tour'
import {
  changeSetup,
  getSetup,
  laterSteps,
  setupSteps,
  stepsOf,
  useSetup,
  type SetupStep,
} from '../../sample/setup'
import { Button, buttonClass, cx, Icon } from '../../ui'
import { BareWindow } from './BareWindow'
import styles from './setup.module.css'

const isLater = (step: SetupStep): step is (typeof laterSteps)[number] =>
  laterSteps.some((one) => one === step)

/** Goes on from a step: to the next one, back to Home, or into the app. */
export function useOnward(step: SetupStep): (done: boolean) => void {
  const navigate = useNavigate()
  return (done) => {
    const { mode, finished, reached } = getSetup()
    if (isLater(step)) {
      const others = finished.filter((one) => one !== step)
      changeSetup({ finished: done ? [...others, step] : others })
    }
    // The link is used up.
    if (step === 'account') changeSetup({ invitation: undefined })
    const steps = stepsOf(mode)
    const place = steps.indexOf(step) + 1
    const next = steps[place]
    if (mode === 'later' || !next) {
      if (mode === 'invited') startTour()
      changeSetup({ mode: 'later' })
      void navigate({ to: '/' })
      return
    }
    changeSetup({ reached: Math.max(reached, place) })
    void navigate({ to: '/setup/$step', params: { step: next } })
  }
}

function StepLine({ step }: { step: SetupStep }) {
  const { t } = useTranslation()
  const { mode, reached } = useSetup()
  if (mode === 'later') return null
  const now = setupSteps.indexOf(step)
  const last = setupSteps.indexOf('app')
  return (
    <nav aria-label={t('setup.steps')}>
      <ol className={styles.steps}>
        {stepsOf(mode)
          .slice(0, last + 1)
          .map((one, index) => (
            <li key={one}>
              {index <= reached && index !== now && now <= last ? (
                <Link to="/setup/$step" params={{ step: one }} className={styles.step}>
                  {t(`setup.names.${one}`)}
                </Link>
              ) : (
                <span
                  className={cx(styles.step, index === now && styles.now)}
                  {...(index === now && { 'aria-current': 'step' as const })}
                >
                  {t(`setup.names.${one}`)}
                </span>
              )}
            </li>
          ))}
      </ol>
    </nav>
  )
}

interface SetupFrameProps {
  step: SetupStep
  title: string
  why?: string
  next?: string
  disabled?: boolean
  busy?: boolean
  /** The table in docs/FIRST-RUN.md says which steps can wait. */
  skip?: boolean
  /** Before going on. False stays. Meanwhile the button waits. */
  onNext?: () => boolean | Promise<boolean>
  /** Instead of going back to Home, for somebody who may not go there yet. */
  leave?: { label: string; go: () => Promise<void> }
  /** Instead of "Back" and "Next". */
  buttons?: ReactNode
  dawn?: boolean
  children?: ReactNode
}

export function SetupFrame(props: SetupFrameProps) {
  const { step, title, why, next, disabled, busy, skip, onNext, leave, buttons } = props
  const { dawn, children } = props
  const [waits, setWaits] = useState(false)
  const { t } = useTranslation()
  const { mode } = useSetup()
  const onward = useOnward(step)
  const form = useRef<HTMLFormElement>(null)
  const steps = stepsOf(mode)
  const previous = steps[steps.indexOf(step) - 1]
  useEffect(() => {
    // Enter goes on, also on a page without a field.
    const first = form.current?.querySelector<HTMLElement>(
      'input:not([readonly], [type="radio"], [type="checkbox"], [aria-hidden="true"]), button[type="submit"]:not([disabled])',
    )
    ;(first ?? form.current)?.focus()
  }, [step])

  return (
    <BareWindow title={title} head={<StepLine step={step} />} {...(dawn && { dawn })}>
      <form
        ref={form}
        className={styles.form}
        aria-labelledby="title"
        aria-describedby={why && 'why'}
        tabIndex={-1}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (disabled || busy || waits || buttons) return
          setWaits(true)
          void Promise.resolve(onNext?.()).then((ready) => {
            setWaits(false)
            if (ready !== false) onward(true)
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
        <div className={styles.buttons}>
          {buttons ?? (
            <>
              {leave ? (
                <Button onClick={() => void leave.go()}>{leave.label}</Button>
              ) : mode === 'later' ? (
                <Link to="/" className={buttonClass()}>
                  {t('ui.cancel')}
                </Link>
              ) : (
                previous && (
                  <Link
                    to="/setup/$step"
                    params={{ step: previous }}
                    className={buttonClass({ icon: true })}
                  >
                    <Icon name="arrow-left" size={16} />
                    {t('setup.back')}
                  </Link>
                )
              )}
              {skip && mode !== 'later' && (
                <Button
                  look="quiet"
                  onClick={() => {
                    onward(false)
                  }}
                >
                  {t('setup.skip')}
                </Button>
              )}
              <Button look="primary" type="submit" disabled={disabled} busy={busy ?? waits}>
                {next ?? (mode === 'later' ? t('setup.save') : t('setup.next'))}
              </Button>
            </>
          )}
        </div>
      </form>
    </BareWindow>
  )
}
