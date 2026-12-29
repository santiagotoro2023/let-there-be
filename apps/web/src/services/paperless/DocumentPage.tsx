import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BarStage } from '../../app/shell'
import { useShortcut } from '../../app/shortcuts'
import { useLocale } from '../../i18n/format'
import { NotFoundPage } from '../../pages/errors/ErrorPages'
import {
  changeDocument,
  documentTypes,
  useDocuments,
  type SampleDocument,
} from '../../sample/documents'
import { Button, Checkbox, Icon, IconButton, KeyHint, Select, TextField, toast } from '../../ui'
import { DocumentsPanel, viewHas } from './DocumentsPanel'
import { dayIn } from './DocumentsPage'
import { TrashDialog } from './TrashDialog'
import styles from './paperless.module.css'

type Field = 'title' | 'sender' | 'date' | 'type' | 'tags'

/** A tick at the field that was saved last. */
function Saved({ on, children }: { on: boolean; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className={styles.saving}>
      {children}
      <span className={styles.tick} role="status">
        {on && (
          <>
            <Icon name="check" size={16} />
            {t('documents.saved')}
          </>
        )}
      </span>
    </div>
  )
}

/** Saves on leaving the field, and only if something changed. */
function SavingField({
  label,
  value,
  type,
  onSave,
}: {
  label: string
  value: string
  type?: 'date'
  onSave: (value: string) => void
}) {
  const [text, setText] = useState(value)
  return (
    <TextField
      label={label}
      {...(type && { type })}
      // Ctrl Z belongs to the text while it is not saved.
      data-unsaved={text !== value || undefined}
      value={text}
      onChange={(event) => {
        setText(event.target.value)
      }}
      onBlur={() => {
        if (text !== value && (text || !type)) onSave(text)
      }}
    />
  )
}

export function DocumentPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const { document: id } = useParams({ strict: false })
  const { view = 'all' } = useSearch({ strict: false })
  const all = useDocuments()
  const tags = [...new Set(all.flatMap((one) => one.tags))].sort()
  const list = all
    .filter((one) => viewHas(view, one) || one.id === id)
    .sort((a, b) => b.date.localeCompare(a.date))
  const place = list.findIndex((one) => one.id === id)
  const document = list[place]

  const [saved, setSaved] = useState<{ document: string; field: Field; undo: () => void }>()
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    if (!saved) return
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return
      if (event.target instanceof HTMLElement && 'unsaved' in event.target.dataset) return
      event.preventDefault()
      saved.undo()
      setSaved(undefined)
      toast.done(t('documents.undone'))
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [saved, t])

  const open = (next: SampleDocument | undefined) => {
    if (next) {
      void navigate({
        to: '/a/$app/document/$document',
        params: { app: 'paperless', document: next.id },
        search: { view },
      })
    } else void navigate({ to: '/a/$app', params: { app: 'paperless' }, search: { view } })
  }
  const next = list[place + 1]
  const previous = list[place - 1]
  const finish = () => {
    if (!document?.inbox) return
    // Ctrl Enter from inside a field: leaving it saves what stands there.
    if (window.document.activeElement instanceof HTMLElement) window.document.activeElement.blur()
    const undo = changeDocument(document.id, { inbox: false })
    toast.done(t('documents.isDone', { name: document.title }), { undo })
    open(next ?? previous)
  }
  useShortcut('j', () => {
    if (next) open(next)
  })
  useShortcut('k', () => {
    if (previous) open(previous)
  })
  useShortcut('ctrl enter', finish)
  if (!document) return <NotFoundPage />

  const save = <Key extends Field>(field: Key, value: SampleDocument[Key]) => {
    setSaved({
      document: document.id,
      field,
      undo: changeDocument(document.id, { [field]: value }),
    })
  }
  const ticked = (field: Field) => saved?.document === document.id && saved.field === field

  return (
    <>
      <DocumentsPanel view={view} />
      <BarStage
        title={document.title}
        bar={
          <>
            <IconButton
              icon="arrow-left"
              label={t('documents.back')}
              onClick={() => {
                open(undefined)
              }}
            />
            <h1 className={styles.name}>{document.title}</h1>
            <span className={styles.place}>
              {t('documents.place', { place: place + 1, count: list.length })}
            </span>
            <IconButton
              icon="chevron-up"
              label={t('documents.previous')}
              keys={['K']}
              disabled={!previous}
              onClick={() => {
                open(previous)
              }}
            />
            <IconButton
              icon="chevron-down"
              label={t('documents.next')}
              keys={['J']}
              disabled={!next}
              onClick={() => {
                open(next)
              }}
            />
            <IconButton
              icon="trash"
              label={t('documents.trash')}
              onClick={() => {
                setAsking(true)
              }}
            />
          </>
        }
      >
        <div className={styles.reader}>
          <div
            className={styles.desk}
            tabIndex={0}
            role="group"
            aria-label={t('documents.preview')}
          >
            <article className={styles.paper}>
              <p className={styles.letterhead}>{document.sender}</p>
              <p>{dayIn(locale, document.date)}</p>
              {document.text.map((line, index) =>
                index === 0 ? (
                  <p key={line} className={styles.subject}>
                    {line}
                  </p>
                ) : (
                  <p key={line}>{line}</p>
                ),
              )}
            </article>
          </div>
          {/* Another document starts with fresh fields. */}
          <div key={document.id} className={styles.fields}>
            <Saved on={ticked('title')}>
              <SavingField
                key={document.title}
                label={t('documents.title')}
                value={document.title}
                onSave={(title) => {
                  save('title', title)
                }}
              />
            </Saved>
            <Saved on={ticked('sender')}>
              <SavingField
                key={document.sender}
                label={t('documents.sender')}
                value={document.sender}
                onSave={(sender) => {
                  save('sender', sender)
                }}
              />
            </Saved>
            <Saved on={ticked('date')}>
              <SavingField
                key={document.date}
                label={t('documents.date')}
                type="date"
                value={document.date}
                onSave={(date) => {
                  save('date', date)
                }}
              />
            </Saved>
            <Saved on={ticked('type')}>
              <Select
                label={t('documents.type')}
                value={document.type}
                onChange={(type) => {
                  save('type', type)
                }}
                options={documentTypes.map((value) => ({
                  value,
                  label: t(`documents.types.${value}`),
                }))}
              />
            </Saved>
            <Saved on={ticked('tags')}>
              <fieldset className={styles.tags}>
                <legend>{t('documents.tags')}</legend>
                {tags.map((tag) => (
                  <Checkbox
                    key={tag}
                    label={tag}
                    checked={document.tags.includes(tag)}
                    onChange={(on) => {
                      save(
                        'tags',
                        on
                          ? [...document.tags, tag]
                          : document.tags.filter((other) => other !== tag),
                      )
                    }}
                  />
                ))}
              </fieldset>
            </Saved>
            {document.inbox && (
              <div className={styles.finish}>
                <Button look="primary" icon="check" onClick={finish}>
                  {t('home.done')}
                </Button>
                <KeyHint keys={['Ctrl', '↵']} />
              </div>
            )}
          </div>
        </div>
        {asking && (
          <TrashDialog
            document={document}
            onClose={() => {
              setAsking(false)
            }}
            onGone={() => {
              setAsking(false)
              open(next ?? previous)
            }}
          />
        )}
      </BarStage>
    </>
  )
}
