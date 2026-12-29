import type { OwnSession } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { deviceName } from '../../app/device'
import { useProblems } from '../../app/problems'
import { agoIn, minutesSince, useLocale } from '../../i18n/format'
import { call } from '../../server/api'
import { askAgain } from '../../server/queries'
import { Button, Card, Row, Status, toast } from '../../ui'

/** Where somebody is signed in. `path`: their list on the server, the own one or a person's. */
export function Devices({ path, sessions }: { path: string; sessions: readonly OwnSession[] }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { attempt } = useProblems()
  const end = (what: string) =>
    void attempt(t('account.notSignedOut'), async () => {
      await call('DELETE', what)
      await askAgain(path)
      toast.done(t('account.deviceOut'))
    })
  if (sessions.length === 0) {
    return (
      <Card>
        <Row title={t('users.noDevices')} />
      </Card>
    )
  }
  return (
    <Card>
      {sessions.map(({ id, device, address, lastUsedAt, current }) => {
        const name = deviceName(device) || t('account.unknownDevice')
        const time = agoIn(locale, minutesSince(lastUsedAt))
        return (
          <Row
            key={id}
            icon="monitor"
            title={name}
            description={current ? address : `${address}, ${t('account.lastUsed', { time })}`}
            end={
              current ? (
                <Status tone="ok" word={t('account.thisDevice')} />
              ) : (
                <Button
                  size="small"
                  aria-label={t('account.signOutNamed', { name })}
                  onClick={() => {
                    end(`${path}/${id}`)
                  }}
                >
                  {t('account.signOut')}
                </Button>
              )
            }
          />
        )
      })}
      {sessions.length > 1 && sessions.some(({ current }) => current) && (
        <Row
          title={t('account.others')}
          description={t('account.othersText')}
          end={
            <Button
              size="small"
              onClick={() => {
                end(path)
              }}
            >
              {t('account.signOutOthers')}
            </Button>
          }
        />
      )}
    </Card>
  )
}
