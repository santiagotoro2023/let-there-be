import type { AgentModule, App, AppSettings, Pairing } from '@let-there-be/shared'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { call } from '../../server/api'
import { askAgain } from '../../server/queries'
import { Button, Row, Sheet, toast } from '../../ui'
import { PairingLine } from '../hosts/PairingLine'

/** Our program on the machine of the app. Where we do not get in, somebody has to renew it. */
export function AgentRow({ app, agent }: { app: App; agent: NonNullable<AppSettings['agent']> }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const [busy, setBusy] = useState(false)
  const [pairing, setPairing] = useState<string>()
  const { version, isOld, byItself } = agent
  // The same line as the first time: it finds what is there and replaces only the agent.
  const wanted = { module: app.connector as AgentModule }
  const begin = async () => {
    setBusy(true)
    await attempt(t('hostGuide.noLine'), async () => {
      setPairing((await call<Pairing>('POST', '/hosts/pairings', wanted)).id)
    })
    setBusy(false)
  }
  const joined = useCallback(() => {
    setPairing(undefined)
    void askAgain(`/apps/${app.id}/settings`)
    toast.done(t('appSettings.agent.renewed'))
  }, [app.id, t])
  return (
    <>
      <Row
        title={t('appSettings.agent.title')}
        description={t(
          !isOld
            ? 'appSettings.agent.text'
            : byItself
              ? 'appSettings.agent.follows'
              : 'appSettings.agent.old',
        )}
        value={t('appSettings.agent.version', { version })}
        end={
          isOld && !byItself ? (
            <Button size="small" busy={busy} onClick={() => void begin()}>
              {t('appSettings.agent.renew')}
            </Button>
          ) : undefined
        }
      />
      <Sheet
        open={pairing !== undefined}
        onClose={() => {
          setPairing(undefined)
        }}
        title={t('appSettings.agent.renewTitle', { name: app.name })}
        description={t('appSettings.agent.renewText')}
      >
        {pairing !== undefined && (
          <PairingLine
            id={pairing}
            wanted={wanted}
            how={(['shell', 'paste', 'yes'] as const).map((one) => t(`vpnGuide.line.how.${one}`))}
            waiting={t('vpnGuide.line.waiting')}
            onRenew={setPairing}
            onJoined={joined}
          />
        )}
      </Sheet>
    </>
  )
}
