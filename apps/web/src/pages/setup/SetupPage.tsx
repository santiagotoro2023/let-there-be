import { Navigate, useParams } from '@tanstack/react-router'
import type { ComponentType } from 'react'
import { useSession } from '../../app/session'
import { AccountStep, FactorStep, LanguageStep, LookStep } from './PersonSteps'
import { HostStep } from './HostStep'
import { stepsFor, useSetup, type SetupStep } from './state'

const pages: Record<SetupStep, ComponentType> = {
  language: LanguageStep,
  account: AccountStep,
  factor: FactorStep,
  look: LookStep,
  host: HostStep,
}

/** The wizard, one step per address (docs/FIRST-RUN.md section 1). */
export function SetupPage() {
  const { step: wanted } = useParams({ from: '/setup/$step' })
  const { mode, reached } = useSetup()
  const session = useSession()
  const steps = stepsFor(mode)
  const step = steps.find((one) => one === wanted)
  if (!step) return <Navigate to="/" replace />
  if (mode === 'later') {
    // Somebody whose role or network demands a second factor, and who has none.
    if (session?.state !== 'factor') return <Navigate to="/" replace />
    if (step === 'factor') return <FactorStep />
    return <Navigate to="/setup/$step" params={{ step: 'factor' }} replace />
  }
  const furthest = steps[Math.min(reached, steps.length - 1)]
  // Nobody jumps over a question by typing an address.
  if (furthest && steps.indexOf(step) > reached) {
    return <Navigate to="/setup/$step" params={{ step: furthest }} replace />
  }
  const Page = pages[step]
  return <Page />
}
