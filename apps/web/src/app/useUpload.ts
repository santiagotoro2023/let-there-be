import type { UploadKind } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { call, refusal } from '../server/api'
import { toast } from '../ui'
import { useProblems } from './problems'

const most = 10 * 1024 * 1024
/** What a browser offers to choose. The server checks what a file really is. */
export const pictureTypes = 'image/png,image/jpeg,image/webp,image/avif,image/svg+xml'

/** Brings a picture along. The server draws it anew. Gives back its ID, or says why there is none. */
export function useUpload(kind: UploadKind) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const { say } = useProblems()

  const upload = async (file: File): Promise<string | undefined> => {
    const title = t('sidebar.notUploaded')
    if (file.size > most) {
      toast.failed(title, t('sidebar.tooLarge'))
      return undefined
    }
    setBusy(true)
    try {
      return (await call<{ id: string }>('POST', `/me/uploads?kind=${kind}`, file)).id
    } catch (error) {
      const full = refusal(error)?.detail === 'full'
      const why = full
        ? t('sidebar.tooManyPictures')
        : say(error, { invalid: t('sidebar.noPicture') })
      toast.failed(title, why)
      return undefined
    } finally {
      setBusy(false)
    }
  }
  return { busy, upload }
}
