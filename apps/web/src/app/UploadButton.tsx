import type { UploadKind } from '@let-there-be/shared'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OwnPicture } from '../art/pictures'
import { call, refusal } from '../server/api'
import { Button, toast } from '../ui'
import { useProblems } from './problems'

const most = 10 * 1024 * 1024

/** Brings a picture along. The server checks what it really is and draws it anew. */
export function UploadButton({
  kind,
  onUploaded,
}: {
  kind: UploadKind
  onUploaded: (name: OwnPicture) => void
}) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const { say } = useProblems()

  const upload = async (file: File) => {
    const title = t('sidebar.notUploaded')
    if (file.size > most) {
      toast.failed(title, t('sidebar.tooLarge'))
      return
    }
    setBusy(true)
    try {
      const { id } = await call<{ id: string }>('POST', `/me/uploads?kind=${kind}`, file)
      onUploaded(`upload:${id}`)
    } catch (error) {
      const full = refusal(error)?.detail === 'full'
      const why = full
        ? t('sidebar.tooManyPictures')
        : say(error, { invalid: t('sidebar.noPicture') })
      toast.failed(title, why)
    }
    setBusy(false)
  }

  return (
    <div>
      <Button size="small" busy={busy} onClick={() => input.current?.click()}>
        {t('sidebar.upload')}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/svg+xml"
        hidden
        aria-label={t('sidebar.upload')}
        onChange={(event) => {
          const [file] = event.target.files ?? []
          // The same file a second time is a change as well.
          event.target.value = ''
          if (file) void upload(file)
        }}
      />
    </div>
  )
}
