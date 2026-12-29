import { Dialog as Base } from '@base-ui/react/dialog'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, IconButton } from './Button'
import { cx } from './cx'
import styles from './Dialog.module.css'

interface Surface {
  open: boolean
  onClose: () => void
  title: string
  description?: ReactNode
  children?: ReactNode
  /** Buttons, the main one last. */
  actions?: ReactNode
}

function Popup({
  open,
  onClose,
  title,
  description,
  children,
  actions,
  className,
  closeButton,
}: Surface & { className: string; closeButton: boolean }) {
  const { t } = useTranslation()
  return (
    <Base.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Base.Portal>
        <Base.Backdrop className={styles.scrim} />
        <Base.Popup className={className}>
          <div className={styles.head}>
            <Base.Title className={styles.title}>{title}</Base.Title>
            {closeButton && <IconButton icon="close" label={t('ui.close')} onClick={onClose} />}
          </div>
          <div className={styles.body}>
            {description && (
              <Base.Description className={styles.description}>{description}</Base.Description>
            )}
            {children}
          </div>
          {actions && <div className={styles.foot}>{actions}</div>}
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  )
}

/** In the middle. The title asks the question. `wide` for a diff. */
export function Dialog({ wide, ...rest }: Surface & { wide?: boolean }) {
  return (
    <Popup
      {...rest}
      className={cx(styles.dialog, wide && styles.wide)}
      closeButton={!rest.actions}
    />
  )
}

/** From the right, for creating and editing. */
export function Sheet(props: Surface) {
  return <Popup {...props} className={styles.sheet ?? ''} closeButton />
}

interface ConfirmProps extends Omit<Surface, 'actions'> {
  /** Names the action: "Stop VM". */
  confirm: string
  onConfirm: () => void
  /** Something is lost or interrupted. */
  destructive?: boolean
  busy?: boolean
  /** As long as something is missing, for example the typed name. */
  blocked?: boolean
  wide?: boolean
}

export function ConfirmDialog(props: ConfirmProps) {
  const { confirm, onConfirm, destructive, busy, blocked, ...rest } = props
  const { t } = useTranslation()
  return (
    <Dialog
      {...rest}
      actions={
        <>
          <Button size="footer" onClick={rest.onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            size="footer"
            look={destructive ? 'danger' : 'primary'}
            busy={busy ?? false}
            disabled={blocked ?? false}
            onClick={onConfirm}
          >
            {confirm}
          </Button>
        </>
      }
    />
  )
}
