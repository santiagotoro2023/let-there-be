import { Toast as Base } from '@base-ui/react/toast'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, IconButton } from './Button'
import { Icon } from './Icon'
import { takeToasts } from './Toast'
import styles from './Toast.module.css'

const manager = Base.createToastManager()

function List() {
  const { t } = useTranslation()
  const { toasts, close } = Base.useToastManager()
  return toasts.map((entry) => (
    <Base.Root key={entry.id} toast={entry} className={styles.toast} swipeDirection="right">
      <span className={styles.sign}>
        <Icon name={entry.type === 'error' ? 'warning-diamond' : 'check'} size={16} />
      </span>
      {/* Failures are read out at once, everything else when there is a pause. */}
      <div className={styles.words} {...(entry.type === 'error' && { role: 'alert' })}>
        <Base.Title className={styles.title} />
        <Base.Description className={styles.description} />
      </div>
      {entry.actionProps && (
        <Button
          size="small"
          onClick={(event) => {
            entry.actionProps?.onClick?.(event)
            close(entry.id)
          }}
        >
          {t('ui.undo')}
        </Button>
      )}
      <IconButton
        icon="close"
        size="small"
        label={t('ui.close')}
        onClick={() => {
          close(entry.id)
        }}
      />
    </Base.Root>
  ))
}

/** Everything that was told, in the corner. */
export function ToastList() {
  // After the provider has begun to listen: effects run from the inside out.
  useEffect(() => takeToasts(manager.add), [])
  return (
    <Base.Provider toastManager={manager} limit={3}>
      <Base.Portal>
        <Base.Viewport className={styles.viewport}>
          <List />
        </Base.Viewport>
      </Base.Portal>
    </Base.Provider>
  )
}
