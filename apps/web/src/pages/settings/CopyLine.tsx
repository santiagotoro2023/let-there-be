import { useTranslation } from 'react-i18next'
import { Button, copyText, TextField, toast } from '../../ui'
import styles from './settings.module.css'

/** Something to take elsewhere: a link, or a command. */
export function CopyLine({
  label,
  value,
  copied,
}: {
  label: string
  value: string
  /** What the toast says afterwards. */
  copied: string
}) {
  const { t } = useTranslation()
  return (
    <div className={styles.link}>
      <TextField label={label} code readOnly value={value} />
      <Button
        icon="copy"
        onClick={() => {
          copyText(value).then(
            () => {
              toast.done(copied)
            },
            () => {
              toast.failed(t('errors.notCopied'), t('errors.notCopiedText'))
            },
          )
        }}
      >
        {t('users.copy')}
      </Button>
    </div>
  )
}
