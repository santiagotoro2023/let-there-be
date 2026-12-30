import type { App } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { refusal } from '../../server/api'
import { Button, ConfirmDialog, Dialog, TextField, toast } from '../../ui'
import { act } from '../service'
import type { ModelActions } from './models'

/** As Ollama allows it. The server checks the same, this only says it earlier. */
export const isName = (text: string) =>
  /^[\w.-]+(?::\d+)?(?:\/[\w.-]+){0,3}(?::[\w.-]+)?$/.test(text)

/** Asks for the name of something new. `save` gives back what is wrong, or nothing. */
export function NameDialog({
  title,
  description,
  confirm,
  proposed,
  onClose,
  save,
}: {
  title: string
  description: string
  confirm: string
  proposed: string
  onClose: () => void
  save: (name: string, replace: boolean) => Promise<unknown>
}) {
  const { t } = useTranslation()
  const { say } = useProblems()
  const [name, setName] = useState(proposed)
  const [wrong, setWrong] = useState<string>()
  /** The name that is taken already, until it changes. */
  const [taken, setTaken] = useState<string>()
  const [busy, setBusy] = useState(false)
  const typed = name.trim()
  const isTaken = taken === typed

  const run = async () => {
    if (!isName(typed)) {
      setWrong(t('models.badName'))
      return
    }
    setBusy(true)
    try {
      await save(typed, isTaken)
      onClose()
    } catch (error) {
      if (refusal(error)?.detail === 'name_taken') setTaken(typed)
      else setWrong(say(error))
      setBusy(false)
    }
  }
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
            look={isTaken ? 'danger' : 'primary'}
            busy={busy}
            disabled={!typed}
            onClick={() => void run()}
          >
            {isTaken ? t('models.replace') : confirm}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          // Replacing something needs the button itself.
          if (typed && !isTaken) void run()
        }}
      >
        <TextField
          label={t('models.name')}
          help={t('models.nameHelp')}
          error={wrong ?? (isTaken ? t('models.taken') : undefined)}
          code
          autoComplete="off"
          spellCheck={false}
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            setWrong(undefined)
          }}
        />
      </form>
    </Dialog>
  )
}

/** The questions behind the menu of a model. */
export function ModelQuestions({
  app,
  actions: { asked, answered, remove },
  onDeleted,
}: {
  app: App
  actions: ModelActions
  onDeleted?: () => void
}) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  if (asked?.what === 'copy') {
    const { name } = asked
    return (
      <NameDialog
        title={t('models.copyTitle', { name })}
        description={t('models.copyText')}
        confirm={t('models.copyDo')}
        proposed={`${(name.split(':')[0] ?? name).split('/').at(-1) ?? name}-copy`}
        onClose={answered}
        save={async (to) => {
          await act(app, 'model.copy', { name, to })
          toast.done(t('models.copied', { name, to }))
        }}
      />
    )
  }
  return (
    <ConfirmDialog
      open={asked !== undefined}
      onClose={answered}
      title={t('models.deleteAsk', { name: asked?.name ?? '' })}
      description={t('models.deleteText')}
      confirm={t('models.delete')}
      destructive
      busy={busy}
      onConfirm={() => {
        if (!asked) return
        setBusy(true)
        void remove(asked.name).then((worked) => {
          setBusy(false)
          if (!worked) return
          answered()
          onDeleted?.()
        })
      }}
    />
  )
}
