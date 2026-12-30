import type { App, VpnServer } from '@let-there-be/shared'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { Button, Notice, toast } from '../../ui'
import { act } from '../service'
import { mayChangeServer } from './vpn'

/** A change of the server goes back by itself, unless somebody is still there to say no. */
export function Waiting({ app, waiting }: { app: App; waiting: VpnServer['waiting'] }) {
  if (!waiting || !mayChangeServer(app)) return null
  return <Countdown key={waiting.id} app={app} {...waiting} />
}

function Countdown({ app, id, secondsLeft }: { app: App; id: string; secondsLeft: number }) {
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
    const worked = await attempt(t('vpn.waiting.failed'), () => act(app, `server.${which}`, { id }))
    if (worked) toast.done(t(`vpn.waiting.done.${which}`))
    setBusy(undefined)
  }
  return (
    <Notice
      title={t('vpn.waiting.title')}
      text={t('vpn.waiting.text', { count: left })}
      actions={
        <>
          <Button
            size="small"
            look="primary"
            busy={busy === 'keep'}
            onClick={() => void answer('keep')}
          >
            {t('vpn.waiting.keep')}
          </Button>
          <Button size="small" busy={busy === 'back'} onClick={() => void answer('back')}>
            {t('vpn.waiting.back')}
          </Button>
        </>
      }
    />
  )
}
