import { Toast as Base } from '@base-ui/react/toast'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, IconButton } from './Button'
import { Icon } from './Icon'
import styles from './Toast.module.css'

const manager = Base.createToastManager()

interface Told {
  description?: string
  /** Only where it really undoes. */
  undo?: () => void
}

export const toast = {
  /** Repeats the verb of the button: "VM stopped". Leaves after 5 seconds. */
  done: (title: string, { description, undo }: Told = {}): void => {
    manager.add({
      title,
      description,
      type: 'done',
      timeout: 5000,
      ...(undo && { actionProps: { onClick: undo } }),
    })
  },
  /** What happened and what to do now. Stays until it is closed. */
  failed: (title: string, description: string): void => {
    manager.add({ title, description, type: 'error', timeout: 0, priority: 'high' })
  },
}

function List() {
  const { t } = useTranslation()
  const { toasts, close } = Base.useToastManager()
  return toasts.map((entry) => (
    <Base.Root key={entry.id} toast={entry} className={styles.toast} swipeDirection="right">
      <span className={styles.sign}>
        <Icon name={entry.type === 'error' ? 'warning-diamond' : 'check'} size={16} />
      </span>
      <div className={styles.words}>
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

/** Goes once around the app. */
export function Toasts({ children }: { children: ReactNode }) {
  return (
    <Base.Provider toastManager={manager} limit={3}>
      {children}
      <Base.Portal>
        <Base.Viewport className={styles.viewport}>
          <List />
        </Base.Viewport>
      </Base.Portal>
    </Base.Provider>
  )
}
