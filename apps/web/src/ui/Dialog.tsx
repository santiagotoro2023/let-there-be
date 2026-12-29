import { Dialog as Base } from '@base-ui/react/dialog'
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, IconButton } from './Button'
import { cx } from './cx'
import styles from './Dialog.module.css'
import { TextField } from './Field'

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
  const body = useRef<HTMLDivElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  /** Whoever opens a form wants to type, so not the button that closes it. */
  const firstField = () =>
    body.current?.querySelector<HTMLElement>(
      ':is(input, textarea):not([readonly], [disabled], [type="radio"], [type="checkbox"], [aria-hidden="true"])',
    ) ??
    // Nothing to type and nothing to answer: the text itself, instead of the button that closes it.
    (actions ? true : popup.current)
  return (
    <Base.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Base.Portal>
        <Base.Backdrop className={styles.scrim} />
        <Base.Popup
          ref={popup}
          className={className}
          initialFocus={firstField}
          data-sheet={className === styles.sheet || undefined}
        >
          <div className={styles.head}>
            <Base.Title className={styles.title}>{title}</Base.Title>
            {closeButton && <IconButton icon="close" label={t('ui.close')} onClick={onClose} />}
          </div>
          <div ref={body} className={styles.body}>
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
  /** For what cannot be taken back: the name has to be typed first. */
  typed?: { text: string; label: string }
  wide?: boolean
}

export function ConfirmDialog(props: ConfirmProps) {
  const { confirm, onConfirm, destructive, busy, typed, children, ...rest } = props
  const [text, setText] = useState('')
  const [wasOpen, setWasOpen] = useState(rest.open)
  if (rest.open !== wasOpen) {
    setWasOpen(rest.open)
    setText('')
  }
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
            disabled={typed !== undefined && text.trim() !== typed.text}
            onClick={onConfirm}
          >
            {confirm}
          </Button>
        </>
      }
    >
      {children}
      {typed && (
        <TextField
          label={typed.label}
          autoComplete="off"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
          }}
        />
      )}
    </Dialog>
  )
}
