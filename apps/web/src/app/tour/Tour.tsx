import { Suspense, useEffect } from 'react'
import { call } from '../../server/api'
import { laterOn } from '../later'
import { loadSession, useViewer } from '../session'
import { startTour, useTour } from './tour'

const Steps = laterOn(() => import('./Steps').then((all) => all.Steps))

/** Begins by itself for somebody who is here for the first time. */
export function Tour() {
  const { me } = useViewer()
  const isOn = useTour() !== undefined
  const isNew = !me.toured && !me.viewingAs
  useEffect(() => {
    if (!isNew) return
    startTour()
    // At its beginning, not at its end: whoever closes the page has had enough of it.
    call('POST', '/me/toured')
      .then(loadSession)
      .catch(() => undefined)
  }, [isNew, me.id])

  return isOn ? (
    <Suspense>
      <Steps />
    </Suspense>
  ) : null
}
