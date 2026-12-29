import { Link, useSearch } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { useLocale } from '../../i18n/format'
import { addDocument, useDocuments, type SampleDocument } from '../../sample/documents'
import { Button, EmptyState, SearchField, Table, toast } from '../../ui'
import { DocumentsPanel, viewHas } from './DocumentsPanel'
import { TrashDialog } from './TrashDialog'
import styles from './paperless.module.css'

/** A date without a time, shown as it stands on the paper. */
export const dayIn = (locale: string, date: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date))

export function DocumentsPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const { view: chosen } = useSearch({ strict: false })
  const documents = useDocuments()
  const waiting = documents.some(({ inbox }) => inbox)
  const view = chosen ?? (waiting ? 'inbox' : 'all')
  const [search, setSearch] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const [trashing, setTrashing] = useState<SampleDocument>()
  const [dropping, setDropping] = useState(false)
  const words = search.trim().toLowerCase()
  const shown = documents.filter(
    (one) =>
      viewHas(view, one) &&
      [one.title, one.sender, ...one.tags, ...one.text].some((text) =>
        text.toLowerCase().includes(words),
      ),
  )
  const upload = (files: FileList | null) => {
    const names = [...(files ?? [])].map(({ name }) => name.replace(/\.[^.]+$/, ''))
    names.forEach(addDocument)
    if (names.length > 0) toast.done(t('documents.uploaded', { count: names.length }))
  }
  const title = view === 'inbox' ? t('documents.inbox') : view === 'all' ? t('documents.all') : view

  return (
    <>
      <DocumentsPanel view={view} />
      <Stage
        title={title}
        description={t('documents.count', { count: shown.length })}
        actions={
          <>
            <div className={styles.search}>
              <SearchField label={t('documents.search')} value={search} onSearch={setSearch} />
            </div>
            <Button
              look="primary"
              icon="upload"
              onClick={() => {
                file.current?.click()
              }}
            >
              {t('documents.upload')}
            </Button>
            <input
              ref={file}
              type="file"
              multiple
              hidden
              aria-label={t('documents.upload')}
              onChange={(event) => {
                upload(event.target.files)
                event.target.value = ''
              }}
            />
          </>
        }
      >
        <div
          className={styles.drop}
          data-over={dropping || undefined}
          onDragOver={(event) => {
            event.preventDefault()
            setDropping(true)
          }}
          onDragLeave={() => {
            setDropping(false)
          }}
          onDrop={(event) => {
            event.preventDefault()
            setDropping(false)
            upload(event.dataTransfer.files)
          }}
        >
          {shown.length === 0 ? (
            <EmptyState
              title={words ? t('ui.noMatch') : t('documents.empty')}
              text={words ? t('documents.noMatchText') : t('documents.emptyText')}
            />
          ) : (
            <Table
              label={title}
              entries={shown}
              idOf={({ id }) => id}
              nameOf={({ title: name }) => name}
              sortedBy={{ id: 'date', desc: true }}
              link={({ id }) => (
                <Link
                  to="/a/$app/document/$document"
                  params={{ app: 'paperless', document: id }}
                  search={{ view }}
                />
              )}
              menu={(one) => [
                {
                  entries: [
                    {
                      label: t('documents.trash'),
                      icon: 'trash',
                      destructive: true,
                      onSelect: () => {
                        setTrashing(one)
                      },
                    },
                  ],
                },
              ]}
              columns={[
                {
                  id: 'title',
                  header: t('documents.title'),
                  cell: (one) => one.title,
                  sortBy: (one) => one.title,
                },
                {
                  id: 'sender',
                  header: t('documents.sender'),
                  cell: ({ sender }) => sender || t('state.unknown'),
                  sortBy: ({ sender }) => sender,
                },
                {
                  id: 'type',
                  header: t('documents.type'),
                  cell: ({ type }) => t(`documents.types.${type}`),
                  sortBy: ({ type }) => type,
                },
                { id: 'tags', header: t('documents.tags'), cell: ({ tags }) => tags.join(', ') },
                {
                  id: 'date',
                  header: t('documents.date'),
                  align: 'end',
                  cell: ({ date }) => dayIn(locale, date),
                  sortBy: ({ date }) => date,
                },
              ]}
            />
          )}
        </div>
        {trashing && (
          <TrashDialog
            document={trashing}
            onClose={() => {
              setTrashing(undefined)
            }}
            onGone={() => {
              setTrashing(undefined)
            }}
          />
        )}
      </Stage>
    </>
  )
}
