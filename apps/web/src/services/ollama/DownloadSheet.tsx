import type { App, SuggestedModel } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { Button, linkClass, Sheet, TextField, toast } from '../../ui'
import { act, useRead } from '../service'
import { ModelChoices } from './ModelChoices'
import { isName } from './ModelDialogs'
import { useModels } from './models'

export function DownloadSheet({ app, onClose }: { app: App; onClose: () => void }) {
  const { t } = useTranslation()
  const { say } = useProblems()
  const [name, setName] = useState('')
  const [wrong, setWrong] = useState<string>()
  const [busy, setBusy] = useState<string>()
  const here = useModels(app).data?.models.map((model) => model.name) ?? []
  // Without them the field still works, so nothing is said when they do not come.
  const suggested = useRead<{ models: SuggestedModel[] }>(app, 'suggestions').data?.models ?? []

  const download = async (wanted: string) => {
    if (!isName(wanted)) {
      setWrong(t('models.badName'))
      return
    }
    setBusy(wanted)
    try {
      await act(app, 'model.download', { name: wanted })
      toast.done(t('models.downloading', { name: wanted }))
      onClose()
    } catch (error) {
      setWrong(say(error))
      setBusy(undefined)
    }
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('models.download')}
      description={t('models.downloadText')}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            size="footer"
            look="primary"
            busy={busy !== undefined && busy === name.trim()}
            disabled={!name.trim()}
            onClick={() => void download(name.trim())}
          >
            {t('models.downloadDo')}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (name.trim()) void download(name.trim())
        }}
      >
        <TextField
          label={t('models.which')}
          help={
            <>
              {t('models.whichHelp')}{' '}
              <a
                className={linkClass}
                href="https://ollama.com/library"
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('models.library')}
              </a>
            </>
          }
          error={wrong}
          code
          autoComplete="off"
          spellCheck={false}
          placeholder="qwen3.5:4b"
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            setWrong(undefined)
          }}
        />
      </form>
      <ModelChoices {...{ app, suggested, here, busy }} onPick={(one) => void download(one)} />
    </Sheet>
  )
}
