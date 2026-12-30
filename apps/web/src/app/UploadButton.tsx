import type { UploadKind } from '@let-there-be/shared'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { OwnPicture } from '../art/pictures'
import { Button } from '../ui'
import { pictureTypes, useUpload } from './useUpload'

/** Brings a picture along, for a background or an icon. */
export function UploadButton({
  kind,
  onUploaded,
}: {
  kind: UploadKind
  onUploaded: (name: OwnPicture) => void
}) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const { busy, upload } = useUpload(kind)

  return (
    <div>
      <Button size="small" busy={busy} onClick={() => input.current?.click()}>
        {t('sidebar.upload')}
      </Button>
      <input
        ref={input}
        type="file"
        accept={pictureTypes}
        hidden
        aria-label={t('sidebar.upload')}
        onChange={(event) => {
          const [file] = event.target.files ?? []
          // The same file a second time is a change as well.
          event.target.value = ''
          if (!file) return
          void upload(file).then((id) => {
            if (id) onUploaded(`upload:${id}`)
          })
        }}
      />
    </div>
  )
}
