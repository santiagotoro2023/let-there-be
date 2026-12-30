import type { App, WebServer } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { Button, Notice, toast } from '../../ui'
import { act } from '../service'
import { Waiting } from '../Waiting'
import { mayChange } from './web'

/** What everybody who looks at NGINX should know first, on each of its pages. */
export function State({ app, server }: { app: App; server: WebServer }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const [busy, setBusy] = useState(false)
  const start = async () => {
    setBusy(true)
    const worked = await attempt(t('web.notStarted'), () => act(app, 'server.start', {}))
    if (worked) toast.done(t('web.started'))
    setBusy(false)
  }
  const { isRunning, isBroken, sayings, waiting } = server
  return (
    <>
      <Waiting app={app} area="config" waiting={waiting} />
      {isBroken && (
        <Notice
          title={t('web.broken')}
          text={[
            t('web.brokenText'),
            ...sayings.map(({ text, file, line }) => t('web.review.at', { text, file, line })),
          ].join(' ')}
        />
      )}
      {!isRunning && (
        <Notice
          title={t('web.notRunning')}
          text={t('web.notRunningText')}
          actions={
            mayChange(app) &&
            !isBroken && (
              <Button size="small" look="primary" busy={busy} onClick={() => void start()}>
                {t('web.start')}
              </Button>
            )
          }
        />
      )}
    </>
  )
}
