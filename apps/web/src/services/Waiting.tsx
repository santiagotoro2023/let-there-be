import type { App } from '@let-there-be/shared'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../app/problems'
import { Button, Notice, toast } from '../ui'
import { act } from './service'

/**
 * A change that could cut somebody off goes back by itself, unless somebody is still there to say no.
 *
 * @param area What the two answers belong to: `<area>.keep` and `<area>.back`.
 */
export function Waiting({
  app,
  area,
  waiting,
}: {
  app: App
  area: 'server' | 'config'
  waiting: { id: string; secondsLeft: number } | null
}) {
  if (!waiting || !app.actions.includes(`${area}.keep`)) return null
  return <Countdown key={waiting.id} app={app} area={area} {...waiting} />
}

function Countdown({
  app,
  area,
  id,
  secondsLeft,
}: {
  app: App
  area: string
  id: string
  secondsLeft: number
}) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const [end] = useState(() => Date.now() + secondsLeft * 1000)
  const [left, setLeft] = useState(secondsLeft)
  const [busy, setBusy] = useState<'keep' | 'back'>()
  useEffect(() => {
    const timer = setInterval(() => {
      setLeft(Math.max(0, Math.round((end - Date.now()) / 1000)))
    }, 500)
    return () => {
      clearInterval(timer)
    }
  }, [end])
  const answer = async (which: 'keep' | 'back') => {
    setBusy(which)
    const worked = await attempt(t('waiting.failed'), () => act(app, `${area}.${which}`, { id }))
    if (worked) toast.done(t(`waiting.done.${which}`))
    setBusy(undefined)
  }
  return (
    <Notice
      title={t('waiting.title')}
      text={t('waiting.text', { count: left })}
      actions={
        <>
          <Button
            size="small"
            look="primary"
            busy={busy === 'keep'}
            onClick={() => void answer('keep')}
          >
            {t('waiting.keep')}
          </Button>
          <Button size="small" busy={busy === 'back'} onClick={() => void answer('back')}>
            {t('waiting.back')}
          </Button>
        </>
      }
    />
  )
}
