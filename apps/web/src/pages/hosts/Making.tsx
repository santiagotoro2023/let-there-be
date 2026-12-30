import type { TaskDetails } from '@let-there-be/shared'
import { useEffect, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import { Loaded } from '../../app/Loaded'
import { TaskSteps } from '../../app/tasks/TasksSheet'
import { askAgain, useServer } from '../../server/queries'
import { GuideFrame } from '../setup/GuideFrame'

/** While a machine is being made. It goes on once what runs there has become an app here. */
export function Making({
  task,
  address,
  connector,
  head,
  title,
  back,
  onMade,
  onUndone,
}: {
  task: string
  /** Where it will be. */
  address: string
  connector: string
  head: ReactNode
  title: string
  back: ReactNode
  /** Both stay the same functions, so that they are called once. */
  onMade: (app: string) => void
  onUndone: () => void
}) {
  const { t } = useTranslation()
  const from = useServer<TaskDetails>(`/tasks/${task}`, { every: 2 })
  const { apps } = useApps()
  const state = from.data?.state
  const app = apps.find(
    (one) => one.connector === connector && new URL(one.address).hostname === address,
  )?.id
  useEffect(() => {
    if (state === 'done') void askAgain('/apps')
    // Taken back, it can be asked for again with other answers.
    if (state === 'undone') onUndone()
  }, [state, onUndone])
  useEffect(() => {
    if (state === 'done' && app) onMade(app)
  }, [state, app, onMade])
  return (
    <GuideFrame
      step="making"
      head={head}
      title={state === 'failed' ? t('place.failed') : title}
      {...(state !== 'failed' && { why: t('place.takes') })}
      back={back}
    >
      <Loaded from={from}>{(found) => <TaskSteps task={found} />}</Loaded>
    </GuideFrame>
  )
}
