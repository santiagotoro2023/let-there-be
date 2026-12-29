import { Navigate, useParams } from '@tanstack/react-router'
import type { ComponentType } from 'react'
import { useSession } from '../../app/session'
import { laterSteps, setupSteps, stepsOf, useSetup, type SetupStep } from '../../sample/setup'
import { DataStep, DomainStep, DoneStep, FirstAppStep, HostStep, ProgressStep } from './LabSteps'
import { AccountStep, FactorStep, LanguageStep, LookStep } from './PersonSteps'

const pages: Record<SetupStep, ComponentType> = {
  language: LanguageStep,
  account: AccountStep,
  factor: FactorStep,
  look: LookStep,
  host: HostStep,
  data: DataStep,
  domain: DomainStep,
  app: FirstAppStep,
  progress: ProgressStep,
  done: DoneStep,
}

/** The wizard, one step per address (docs/FIRST-RUN.md section 1). */
export function SetupPage() {
  const { step: wanted } = useParams({ from: '/setup/$step' })
  const { mode, reached } = useSetup()
  const session = useSession()
  const base = session && 'me' in session ? session.me.role.base : undefined
  const admin = session?.state === 'signed_in' && (base === 'owner' || base === 'admin')
  const step = setupSteps.find((one) => one === wanted)
  if (!step) return <Navigate to="/" replace />
  // Afterwards, only the steps that can be done later still have a page.
  if (mode === 'later') {
    // Somebody whose role or network demands a second factor, and who has none.
    if (session?.state === 'factor') {
      return step === 'factor' ? (
        <FactorStep />
      ) : (
        <Navigate to="/setup/$step" params={{ step: 'factor' }} replace />
      )
    }
    if (!admin || !laterSteps.some((one) => one === step)) return <Navigate to="/" replace />
  } else {
    const steps = stepsOf(mode)
    const place = steps.indexOf(step)
    const furthest = steps[Math.min(reached, steps.length - 1)]
    // Nobody jumps over a question by typing an address.
    if (furthest && (place < 0 || place > reached)) {
      return <Navigate to="/setup/$step" params={{ step: furthest }} replace />
    }
  }
  const Page = pages[step]
  return <Page />
}
