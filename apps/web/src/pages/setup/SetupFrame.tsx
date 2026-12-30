import { Link, useNavigate } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, buttonClass, cx, Icon } from '../../ui'
import { GuideFrame } from './GuideFrame'
import { changeSetup, getSetup, stepsFor, useSetup, type SetupStep } from './state'
import styles from './setup.module.css'

/** Goes on from a step: to the next one, or into the app. */
export function useOnward(step: SetupStep): () => void {
  const navigate = useNavigate()
  return () => {
    const { mode, reached } = getSetup()
    // The link is used up.
    if (step === 'account') changeSetup({ invitation: undefined })
    const steps = stepsFor(mode)
    const place = steps.indexOf(step) + 1
    const next = steps[place]
    if (mode === 'later' || !next) {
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
  const steps = stepsFor(mode)
  const now = steps.indexOf(step)
  return (
    <nav aria-label={t('setup.steps')}>
      <ol className={styles.steps}>
        {steps.map((one, index) => (
          <li key={one}>
            {index <= reached && index !== now ? (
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
  children?: ReactNode
}

export function SetupFrame(props: SetupFrameProps) {
  const { step, title, why, next, disabled, busy, skip, onNext } = props
  const { leave, children } = props
  const { t } = useTranslation()
  const { mode } = useSetup()
  const onward = useOnward(step)
  const steps = stepsFor(mode)
  const previous = steps[steps.indexOf(step) - 1]

  return (
    <GuideFrame
      {...{ title, why, next, disabled, busy, step }}
      head={<StepLine step={step} />}
      back={
        leave ? (
          <Button onClick={() => void leave.go()}>{leave.label}</Button>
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
        )
      }
      aside={
        skip &&
        mode !== 'later' && (
          <Button
            look="quiet"
            onClick={() => {
              onward()
            }}
          >
            {t('setup.skip')}
          </Button>
        )
      }
      onNext={async () => {
        if ((await onNext?.()) !== false) onward()
      }}
    >
      {children}
    </GuideFrame>
  )
}
