import type { App, SuggestedModel } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { sizeIn, useLocale } from '../../i18n/format'
import { Button, Card, linkClass, Row, Section, Sheet, TextField, toast } from '../../ui'
import { act, useRead } from '../service'
import { isName } from './ModelDialogs'
import { useModels } from './models'

export function DownloadSheet({ app, onClose }: { app: App; onClose: () => void }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { say } = useProblems()
  const [name, setName] = useState('')
  const [wrong, setWrong] = useState<string>()
  const [busy, setBusy] = useState(false)
  const here = useModels(app).data?.models.map((model) => model.name) ?? []
  // Without them the field still works, so nothing is said when they do not come.
  const suggested = useRead<{ models: SuggestedModel[] }>(app, 'suggestions').data?.models ?? []
  const own = suggested.filter(({ memory }) => memory !== null)

  const download = async (wanted: string) => {
    if (!isName(wanted)) {
      setWrong(t('models.badName'))
      return
    }
    setBusy(true)
    try {
      await act(app, 'model.download', { name: wanted })
      toast.done(t('models.downloading', { name: wanted }))
      onClose()
    } catch (error) {
      setWrong(say(error))
      setBusy(false)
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
            busy={busy}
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
      {own.length > 0 && (
        <Section title={t('models.suggested')} description={t('models.suggestedText')}>
          <Card>
            {own.map(({ name: one, description, memory }) => (
              <Row
                key={one}
                title={one}
                // In Ollama's own words, which are English.
                description={<span lang="en">{description}</span>}
                value={
                  here.includes(one)
                    ? t('models.here')
                    : t('models.needs', { size: sizeIn(locale, memory ?? 0) })
                }
                {...(!here.includes(one) && {
                  onClick: () => {
                    setName(one)
                    setWrong(undefined)
                  },
                })}
              />
            ))}
          </Card>
        </Section>
      )}
    </Sheet>
  )
}
