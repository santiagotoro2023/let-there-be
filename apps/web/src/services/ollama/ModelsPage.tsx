import type { App, LanguageModel, Task } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useList } from '../../app/lists'
import { Stage } from '../../app/shell'
import { openTasks } from '../../app/tasks/open'
import { agoIn, minutesSince, sizeIn, useLocale } from '../../i18n/format'
import { useServer } from '../../server/queries'
import { Button, Card, EmptyState, LinkButton, Progress, Section, Status, Table } from '../../ui'
import { DownloadSheet } from './DownloadSheet'
import { ModelQuestions } from './ModelDialogs'
import { useModelActions, useModels, useModelWords } from './models'
import styles from './ollama.module.css'

/** What is on its way. It goes on without this page. */
function Downloads({ app }: { app: App }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { data } = useServer<{ tasks: Task[] }>('/tasks')
  const running = (data?.tasks ?? []).filter(
    ({ app: of, kind, state }) =>
      of === app.id &&
      kind === `${app.connector}.model.download` &&
      (state === 'running' || state === 'waiting'),
  )
  if (running.length === 0) return null
  return (
    <Section title={t('models.onTheWay')}>
      <Card>
        {running.map(({ id, thing, progress }) => (
          <div key={id} className={styles.download}>
            <Progress
              label={thing}
              value={progress?.done ?? 0}
              max={progress?.total ?? 0}
              amount={
                progress
                  ? t('tasks.progress', {
                      done: sizeIn(locale, progress.done),
                      total: sizeIn(locale, progress.total),
                    })
                  : t('models.starting')
              }
            />
            <LinkButton
              onClick={() => {
                openTasks(id)
              }}
            >
              {t('models.details')}
            </LinkButton>
          </div>
        ))}
      </Card>
    </Section>
  )
}

export function ModelsPage({ app }: { app: App }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const models = useModels(app)
  const { arrangement } = useList('models')
  const { abilities, ready } = useModelWords()
  const actions = useModelActions(app)
  const [downloading, setDownloading] = useState(false)
  const download = (
    <Button
      look="primary"
      icon="download"
      onClick={() => {
        setDownloading(true)
      }}
    >
      {t('models.download')}
    </Button>
  )
  const isFor = ({ parameters }: LanguageModel) => parameters || t('ui.notMeasured')
  return (
    <Stage
      title={t('models.title')}
      description={t('models.text')}
      {...(actions.can('download') &&
        (models.data?.models.length ?? 0) > 0 && { actions: download })}
    >
      <Downloads app={app} />
      <Loaded from={models}>
        {({ models: all }) =>
          all.length === 0 ? (
            <EmptyState
              title={t('models.none')}
              text={t('models.noneText')}
              {...(actions.can('download') && { action: download })}
            />
          ) : (
            <Table
              label={t('models.title')}
              entries={all}
              idOf={({ name }) => name}
              nameOf={({ name }) => name}
              sortedBy={{ id: 'name', desc: false }}
              arrangement={arrangement}
              link={({ name }) => (
                <Link to="/a/$app/$" params={{ app: app.id, _splat: `models/${name}` }} />
              )}
              menu={actions.menuOf}
              columns={[
                {
                  id: 'name',
                  header: t('models.name'),
                  cell: ({ name }) => name,
                  sortBy: ({ name }) => name,
                },
                {
                  id: 'ready',
                  header: t('apps.state'),
                  cell: (model) => (
                    <Status tone={model.loaded ? 'ok' : 'idle'} word={ready(model)} />
                  ),
                  sortBy: ({ loaded }) => Number(loaded !== null),
                },
                {
                  id: 'abilities',
                  header: t('models.can'),
                  cell: (model) => abilities(model.abilities),
                },
                {
                  id: 'size',
                  header: t('ui.size'),
                  cell: ({ size }) => (size ? sizeIn(locale, size) : t('ui.notMeasured')),
                  sortBy: ({ size }) => size,
                },
                { id: 'parameters', header: t('models.parameters'), cell: isFor, sortBy: isFor },
                {
                  id: 'changed',
                  header: t('models.changed'),
                  cell: ({ changedAt }) => agoIn(locale, minutesSince(changedAt)),
                  sortBy: ({ changedAt }) => minutesSince(changedAt),
                },
                {
                  id: 'quantization',
                  extra: true,
                  header: t('models.quantization'),
                  cell: ({ quantization }) => quantization,
                  sortBy: ({ quantization }) => quantization,
                },
              ]}
            />
          )
        }
      </Loaded>
      {downloading && (
        <DownloadSheet
          app={app}
          onClose={() => {
            setDownloading(false)
          }}
        />
      )}
      <ModelQuestions app={app} actions={actions} />
    </Stage>
  )
}
