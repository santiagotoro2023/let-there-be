import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './Button'
import { Dialog, type Surface } from './Dialog'
import { TextField } from './Field'

export interface ConfirmProps extends Omit<Surface, 'actions'> {
  /** Names the action: "Stop VM". */
  confirm: string
  onConfirm: () => void
  /** Something is lost or interrupted. */
  destructive?: boolean
  busy?: boolean
  /** Something else is missing first. The content says what. */
  blocked?: boolean
  /** For what cannot be taken back: the name has to be typed first. */
  typed?: { text: string; label: string }
  wide?: boolean
}

export function ConfirmDialog(props: ConfirmProps) {
  const { confirm, onConfirm, destructive, busy, blocked, typed, children, ...rest } = props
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
            disabled={blocked === true || (typed !== undefined && text.trim() !== typed.text)}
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
