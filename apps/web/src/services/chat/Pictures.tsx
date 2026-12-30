import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { pictureUrl } from '../../art/pictures'
import { pictureTypes, useUpload } from '../../app/useUpload'
import { IconButton } from '../../ui'
import styles from './pictures.module.css'

/** As many as the server takes with one message. */
const most = 8

/** What stands beside an unfinished text. A reload forgets it, like the text. */
const kept = new Map<string, readonly string[]>()

/** Pictures that go along with the next message. */
export function usePicturesToSend(draft: string) {
  const [ids, setIds] = useState(() => kept.get(draft) ?? [])
  const { busy, upload } = useUpload('chat')
  const change = (next: readonly string[]) => {
    setIds(next)
    if (next.length > 0) kept.set(draft, next)
    else kept.delete(draft)
  }
  return {
    ...{ ids, busy },
    add: async (files: readonly File[]) => {
      let all = ids
      for (const file of files.slice(0, most - ids.length)) {
        const id = await upload(file)
        if (id) change((all = [...all, id]))
      }
    },
    remove: (id: string) => {
      change(ids.filter((one) => one !== id))
    },
    clear: () => {
      change([])
    },
  }
}
export type PicturesToSend = ReturnType<typeof usePicturesToSend>

/** @param cannot Why this model gets none. */
export function AttachButton({
  pictures: { ids, busy, add },
  cannot,
}: {
  pictures: PicturesToSend
  cannot: string | undefined
}) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <IconButton
        icon="image"
        look="quiet"
        label={cannot ?? t('chat.attach')}
        disabled={busy || ids.length >= most}
        // Can still be reached, so that the keyboard also gets to the reason.
        aria-disabled={cannot !== undefined || undefined}
        data-disabled={cannot === undefined ? undefined : ''}
        onClick={cannot === undefined ? () => input.current?.click() : undefined}
      />
      <input
        ref={input}
        type="file"
        multiple
        accept={pictureTypes}
        hidden
        aria-label={t('chat.attach')}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          // The same file a second time is a change as well.
          event.target.value = ''
          void add(files)
        }}
      />
    </>
  )
}

/** Small. A click opens it in full, or with `onRemove` the cross takes it away. */
export function Pictures({
  ids,
  onRemove,
}: {
  ids: readonly string[]
  onRemove?: (id: string) => void
}) {
  const { t } = useTranslation()
  if (ids.length === 0) return null
  return (
    <ul className={styles.pictures} aria-label={t('chat.pictures')}>
      {ids.map((id, place) => {
        const url = pictureUrl(`upload:${id}`)
        const name = t('chat.picture', { place: place + 1 })
        return (
          <li key={id} className={styles.picture}>
            <a href={url} target="_blank" rel="noopener noreferrer">
              <img src={url} alt={name} />
            </a>
            {onRemove && (
              <span className={styles.remove}>
                <IconButton
                  icon="close"
                  size="small"
                  label={t('chat.leaveOut', { name })}
                  onClick={() => {
                    onRemove(id)
                  }}
                />
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
