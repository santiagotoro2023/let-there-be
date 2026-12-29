import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog, TextField } from '../ui'

/** One question: what should it be called? */
export function NameDialog({
  title,
  description,
  confirm,
  initial = '',
  children,
  onClose,
  onName,
}: {
  title: string
  description: string
  confirm: string
  initial?: string
  children?: ReactNode
  onClose: () => void
  /** Gives back whether it worked. Then the dialog closes. */
  onName: (name: string) => Promise<boolean>
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={description}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            size="footer"
            look="primary"
            type="submit"
            form="name"
            disabled={!name.trim()}
            busy={busy}
          >
            {confirm}
          </Button>
        </>
      }
    >
      <form
        id="name"
        onSubmit={(event) => {
          event.preventDefault()
          setBusy(true)
          void onName(name).then((worked) => {
            setBusy(false)
            if (worked) onClose()
          })
        }}
      >
        <TextField
          label={t('users.name')}
          value={name}
          onChange={(event) => {
            setName(event.target.value)
          }}
        />
        {children}
      </form>
    </Dialog>
  )
}
