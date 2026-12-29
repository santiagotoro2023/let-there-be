import { lazy, Suspense } from 'react'
import { useKeys } from '../keys'
import { withTexts } from '../later'
import { useShortcut } from '../shortcuts'
import { openShortcuts, useShortcutsState } from './open'

const ShortcutsDialog = lazy(
  withTexts(async () => ({ default: (await import('./ShortcutsDialog')).ShortcutsDialog })),
)

/** The overview of all shortcuts. Loaded when somebody first asks for it, then it stays. */
export function Shortcuts() {
  const state = useShortcutsState()
  useShortcut(useKeys().keyFor('shortcuts'), openShortcuts)
  if (state === 'unused') return null
  return (
    <Suspense>
      <ShortcutsDialog open={state === 'open'} />
    </Suspense>
  )
}
