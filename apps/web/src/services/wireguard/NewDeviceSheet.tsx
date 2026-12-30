import type { App } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { useViewer } from '../../app/session'
import { Button, Sheet } from '../../ui'
import { tell } from '../service'
import { DeviceFields, deviceWish, emptyDraft, isWhole } from './DeviceFields'
import { DeviceFile } from './DeviceFile'

/** Makes a device. Then the sheet gives way to its file, which nobody can see again. */
export function NewDeviceSheet({ app, onClose }: { app: App; onClose: () => void }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { me } = useViewer()
  const [draft, setDraft] = useState({ ...emptyDraft, person: me.displayName })
  const [busy, setBusy] = useState(false)
  const [made, setMade] = useState<{ name: string; text: string }>()
  const add = async () => {
    setBusy(true)
    await attempt(t('vpn.failed.add'), async () => {
      const wish = { ...deviceWish(draft), on: true }
      const text = await tell(app, 'device.add', wish)
      setMade({ name: wish.name, text })
    })
    setBusy(false)
  }
  if (made) return <DeviceFile device={made.name} text={made.text} onClose={onClose} />
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('vpn.new')}
      actions={
        <Button
          size="footer"
          look="primary"
          busy={busy}
          disabled={!isWhole(draft)}
          onClick={() => void add()}
        >
          {t('vpn.add')}
        </Button>
      }
    >
      <DeviceFields
        draft={draft}
        onChange={(next) => {
          setDraft({ ...draft, ...next })
        }}
      />
    </Sheet>
  )
}
