import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { setPreferences, usePreferences, usePreferenceState } from '../../app/preferences'
import { Stage } from '../../app/shell'
import { canReplace, fieldsOf, ourTexts, type Language } from '../../i18n'
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  Notice,
  Row,
  SearchField,
  TextArea,
  toast,
} from '../../ui'
import styles from './settings.module.css'

/** More than anybody reads. Whoever looks for one text types another word. */
const most = 50

/** The app's own texts, one by one (docs/CUSTOMISING.md section 2, Words). */
export function WordsPage() {
  const { t, i18n } = useTranslation()
  // Not the one that is chosen: its texts could still be on their way.
  const { language } = i18n
  const { words } = usePreferences()
  const { isLocked } = usePreferenceState()
  const locked = isLocked('words')
  const own = words[language] ?? {}
  const [query, setQuery] = useState('')
  const [asked, setAsked] = useState<{ name: string; ours: string }>()

  const all = ourTexts(language as Language).map(([name, ours]) => {
    const mine = own[name]
    // From an imported file there could be some that the app does not show.
    return { name, ours, mine: mine && canReplace(ours, mine) ? mine : undefined }
  })
  const wanted = query.trim().toLowerCase()
  const found = all.filter(({ name, ours, mine }) =>
    wanted
      ? [name, ours, mine ?? ''].some((one) => one.toLowerCase().includes(wanted))
      : mine !== undefined,
  )
  const save = (next: Record<string, string>) => {
    const others = Object.entries(words).filter(([one]) => one !== language)
    const mine = Object.keys(next).length > 0 ? [[language, next] as const] : []
    const both = Object.fromEntries([...others, ...mine])
    setPreferences({ words: Object.keys(both).length > 0 ? both : null })
  }
  const without = (name: string) =>
    Object.fromEntries(Object.entries(own).filter(([one]) => one !== name))

  return (
    <Stage
      width="settings"
      title={t('settings.pages.words')}
      description={t('words.text')}
      actions={
        <Button
          icon="undo"
          disabled={locked || Object.keys(own).length === 0}
          onClick={() => {
            save({})
            toast.done(t('words.isDefault'), {
              undo: () => {
                save(own)
              },
            })
          }}
        >
          {t('home.standard')}
        </Button>
      }
    >
      {locked && <Notice title={t('appearance.words')} text={t('appearance.locked')} />}
      <SearchField label={t('words.search')} value={query} onSearch={setQuery} />
      {found.length === 0 ? (
        <EmptyState
          title={wanted ? t('apps.nothing') : t('words.none')}
          text={wanted ? t('words.nothingText') : t('words.noneText')}
        />
      ) : (
        <Card>
          {found.slice(0, most).map(({ name, ours, mine }) => (
            <Row
              key={name}
              title={mine ?? ours}
              description={mine === undefined ? name : t('words.was', { text: ours })}
              changed={
                mine === undefined || locked
                  ? undefined
                  : {
                      label: t('appearance.reset', { name: ours }),
                      onReset: () => {
                        save(without(name))
                      },
                    }
              }
              end={
                !locked && (
                  <Button
                    size="small"
                    onClick={() => {
                      setAsked({ name, ours })
                    }}
                  >
                    {t('words.change')}
                    <span className="visuallyHidden">{mine ?? ours}</span>
                  </Button>
                )
              }
            />
          ))}
        </Card>
      )}
      {found.length > most && (
        <p className={styles.more}>{t('words.more', { count: found.length - most })}</p>
      )}
      {asked && (
        <WordDialog
          {...asked}
          now={own[asked.name] ?? asked.ours}
          onClose={() => {
            setAsked(undefined)
          }}
          onSave={(text) => {
            const others = without(asked.name)
            save(text === asked.ours ? others : { ...others, [asked.name]: text })
          }}
        />
      )}
    </Stage>
  )
}

function WordDialog({
  ours,
  now,
  onClose,
  onSave,
}: {
  ours: string
  now: string
  onClose: () => void
  onSave: (text: string) => void
}) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState(now)
  const text = typed.trim()
  const needed = fieldsOf(ours)
  const isWhole = canReplace(ours, text)
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('words.ask')}
      description={t('words.was', { text: ours })}
      actions={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button
            look="primary"
            disabled={!text || !isWhole || text.length > 500}
            onClick={() => {
              onSave(text)
              onClose()
            }}
          >
            {t('words.save')}
          </Button>
        </>
      }
    >
      <TextArea
        label={t('words.label')}
        value={typed}
        {...(needed.length > 0 && { help: t('words.fields', { fields: needed.join(', ') }) })}
        error={text && !isWhole ? t('words.missing', { fields: needed.join(', ') }) : undefined}
        onChange={(event) => {
          setTyped(event.target.value)
        }}
      />
    </Dialog>
  )
}
