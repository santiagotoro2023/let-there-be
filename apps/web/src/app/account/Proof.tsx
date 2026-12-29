import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { onApi } from '../../server/api'
import { withTexts } from '../later'

const ProofDialog = lazy(
  withTexts(async () => ({ default: (await import('./ProofDialog')).ProofDialog })),
)

/**
 * "Sign in again" (docs/SECURITY.md section 7). Opens by itself when the server asks for it, and
 * what somebody wanted to do goes on afterwards.
 */
export function Proof() {
  const [open, setOpen] = useState(false)
  const answer = useRef<(worked: boolean) => void>(undefined)

  useEffect(() => {
    onApi({
      prove: () =>
        new Promise((resolve) => {
          // Two things at once ask one question.
          const before = answer.current
          answer.current = (worked) => {
            before?.(worked)
            resolve(worked)
          }
          setOpen(true)
        }),
    })
  }, [])

  if (!open) return null
  return (
    <Suspense>
      <ProofDialog
        onEnd={(worked) => {
          setOpen(false)
          answer.current?.(worked)
          answer.current = undefined
        }}
      />
    </Suspense>
  )
}
