import type { Preferences as Stored } from '@let-there-be/shared'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  readPreferences,
  setPreferences,
  usePreferences,
  usePreferenceState,
} from '../../app/preferences'
import { useProblems } from '../../app/problems'
import { saveFile } from '../../app/saveFile'
import { loadSession, useViewer } from '../../app/session'
import { call } from '../../server/api'
import { Button, Card, Notice, Row, Section, Sheet, toast } from '../../ui'
import { settingKeys, useSettingWords } from './settingWords'

interface Checked {
  preferences: Stored
  unusable: string[]
}

/** The last change, and all settings as a file (docs/CUSTOMISING.md section 3). */
export function TakeAlong() {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { own, undoable } = useViewer().me.preferences
  const { nameOf, valueOf } = useSettingWords()
  const now = usePreferences()
  const { base, isLocked } = usePreferenceState()
  const input = useRef<HTMLInputElement>(null)
  const [found, setFound] = useState<Checked>()

  const read = async (file: File) => {
    let content: unknown
    try {
      // More than this is no file of ours.
      content = file.size < 200_000 ? JSON.parse(await file.text()) : undefined
    } catch {
      content = undefined
    }
    const { app, preferences } = (content ?? {}) as { app?: unknown; preferences?: unknown }
    if (app !== 'let-there-be' || typeof preferences !== 'object' || preferences === null) {
      toast.failed(t('appearance.notOurs'), t('appearance.notOursText'))
      return
    }
    await attempt(t('appearance.notRead'), async () => {
      setFound(await call<Checked>('POST', '/me/preferences/check', { preferences }))
    })
  }

  /** As it would be, with what is not in the file back at its default. */
  const next = { ...base, ...(found && readOwn(found.preferences)) }
  const changes = settingKeys.filter(
    (key) => !isLocked(key) && JSON.stringify(next[key]) !== JSON.stringify(now[key]),
  )
  const close = () => {
    setFound(undefined)
  }

  return (
    <Section title={t('appearance.takeAlong')}>
      <Card>
        <Row
          title={t('appearance.lastChange')}
          description={t('appearance.lastChangeText')}
          end={
            <Button
              size="small"
              disabled={!undoable}
              onClick={() =>
                void attempt(t('appearance.notUndone'), async () => {
                  await call('POST', '/me/preferences/undo')
                  await loadSession()
                })
              }
            >
              {t('ui.undo')}
            </Button>
          }
        />
        <Row
          title={t('appearance.file')}
          description={t('appearance.fileText')}
          end={
            <>
              <Button
                size="small"
                onClick={() => {
                  const content = { app: 'let-there-be', version: 1, preferences: own }
                  const text = `${JSON.stringify(content, null, 2)}\n`
                  saveFile('let-there-be-settings.json', 'application/json', text)
                }}
              >
                {t('appearance.export')}
              </Button>
              <Button size="small" onClick={() => input.current?.click()}>
                {t('appearance.import')}
              </Button>
              <input
                ref={input}
                type="file"
                accept="application/json,.json"
                hidden
                aria-label={t('appearance.import')}
                onChange={(event) => {
                  const [file] = event.target.files ?? []
                  // The same file a second time is a change as well.
                  event.target.value = ''
                  if (file) void read(file)
                }}
              />
            </>
          }
        />
      </Card>
      {found && (
        <Sheet
          open
          onClose={close}
          title={t('appearance.importTitle')}
          description={t(changes.length > 0 ? 'appearance.importText' : 'appearance.importNothing')}
          actions={
            <>
              <Button size="footer" onClick={close}>
                {t('ui.cancel')}
              </Button>
              <Button
                size="footer"
                look="primary"
                disabled={changes.length === 0}
                onClick={() => {
                  const before = Object.fromEntries(changes.map((key) => [key, now[key]]))
                  setPreferences(Object.fromEntries(changes.map((key) => [key, next[key]])))
                  close()
                  toast.done(t('appearance.imported'), {
                    undo: () => {
                      setPreferences(before)
                    },
                  })
                }}
              >
                {t('appearance.takeOver')}
              </Button>
            </>
          }
        >
          {changes.map((key) => (
            <Row
              key={key}
              title={nameOf(key)}
              description={t('appearance.fromTo', {
                from: valueOf(key, now),
                to: valueOf(key, next),
              })}
            />
          ))}
          {found.unusable.length > 0 && (
            <Notice
              title={t('appearance.unusable')}
              text={found.unusable.slice(0, 10).join(', ')}
            />
          )}
        </Sheet>
      )}
    </Section>
  )
}

/** Only what is in it, checked against what this version knows. */
function readOwn(stored: Stored) {
  const all = readPreferences(stored)
  return Object.fromEntries(
    settingKeys.filter((key) => key in stored).map((key) => [key, all[key]]),
  ) as Partial<typeof all>
}
