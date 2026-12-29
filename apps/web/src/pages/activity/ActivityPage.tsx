import type { ActivityChoices, ActivityEntry } from '@let-there-be/shared'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useActivityWords } from '../../app/activity'
import { Loaded } from '../../app/Loaded'
import { useList } from '../../app/lists'
import { useProblems } from '../../app/problems'
import { saveFile } from '../../app/saveFile'
import { Stage } from '../../app/shell'
import { agoIn, minutesSince, useLocale } from '../../i18n/format'
import { Refused } from '../../server/api'
import {
  allActivity,
  useActivity,
  useRecentActivity,
  useServer,
  type ActivityQuery,
} from '../../server/queries'
import {
  Button,
  Card,
  EmptyState,
  Row,
  Section,
  Select,
  Sheet,
  SkeletonRows,
  Status,
  Table,
  TextField,
} from '../../ui'
import styles from './activity.module.css'
import { csvOf } from './csv'
import { SavedFilters } from './SavedFilters'

const any = ''
const spans = { day: 1, week: 7, month: 30 } as const
type Span = keyof typeof spans
const places = ['home', 'vpn', 'internet', 'app', 'console'] as const

const resultOf = ({ problem }: ActivityEntry) => (problem === null ? 'done' : 'failed')

function EntrySheet({ entry }: { entry: ActivityEntry }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const { say } = useProblems()
  const { person } = useSearch({ from: '/app/activity' })
  const { appName, kindName, personName, detailsOf } = useActivityWords()
  const { kind, thing, at, app, from, address, problem } = entry
  const time = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' })
  const details = detailsOf(entry)
  return (
    <Sheet
      open
      onClose={() => {
        void navigate({ to: '/activity', search: person === undefined ? {} : { person } })
      }}
      title={kindName(kind)}
      description={thing}
    >
      <Card>
        <Row title={t('activity.time')} value={time.format(new Date(at))} />
        <Row title={t('activity.person')} value={personName(entry)} />
        <Row title={t('activity.app')} value={appName(app)} />
        <Row
          title={t('activity.from')}
          value={[t(`activity.places.${from}`), address].filter(Boolean).join(', ')}
        />
        <Row
          title={t('activity.result')}
          {...(problem && { description: say(new Refused({ code: problem })) })}
          value={t(`activity.results.${resultOf(entry)}`)}
        />
      </Card>
      {details.length > 0 && (
        <Section title={t('activity.details')}>
          <Card>
            {details.map(({ name, value }) => (
              <Row key={name} title={name} description={value} />
            ))}
          </Card>
        </Section>
      )}
    </Sheet>
  )
}

/** For a link to an entry that is not in the list, because it is older or does not fit the filter. */
function FoundEntry({ id }: { id: string }) {
  const found = useRecentActivity({ id }).data?.entries[0]
  return found && <EntrySheet entry={found} />
}

/** Who did what (docs/SCREENS.md section 8). Nothing here can be changed. */
export function ActivityPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const { attempt } = useProblems()
  const { arrangement } = useList('activity')
  const { view, person = any } = useSearch({ from: '/app/activity' })
  const { appName, kindName, personName, detailsOf } = useActivityWords()
  const [typed, setTyped] = useState('')
  const [span, setSpan] = useState<Span | ''>(any)
  const [query, setQuery] = useState<ActivityQuery>({})
  const change = (next: ActivityQuery) => {
    setQuery((before) => ({ ...before, ...next }))
  }
  const asked = { ...query, person }
  const log = useActivity(asked)
  const choices = useServer<ActivityChoices>('/activity/choices').data
  const { people = [], apps = [], kinds = [] } = choices ?? {}
  const entries = log.data?.pages.flatMap((page) => page.entries) ?? []
  const opened = entries.find(({ id }) => id === view)
  const filtered = Object.values(asked).some(Boolean)

  // Asks when the typing pauses, not at every letter.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery((before) => ((before.thing ?? '') === typed ? before : { ...before, thing: typed }))
    }, 250)
    return () => {
      clearTimeout(timer)
    }
  }, [typed])

  const setPerson = (next: string) => {
    void navigate({ to: '/activity', search: next === any ? {} : { person: next }, replace: true })
  }

  const save = () =>
    attempt(t('activity.notSaved'), async () => {
      const lines = (await allActivity(asked)).map((entry) => [
        entry.at,
        personName(entry),
        kindName(entry.kind),
        entry.thing,
        detailsOf(entry)
          .map(({ name, value }) => `${name}: ${value}`)
          .join('; '),
        appName(entry.app),
        t(`activity.places.${entry.from}`),
        entry.address,
        t(`activity.results.${resultOf(entry)}`),
      ])
      const heads = ['time', 'person', 'what', 'thing', 'details', 'app', 'from'] as const
      const head = [
        ...heads.map((name) => t(`activity.${name}`)),
        t('activity.address'),
        t('activity.result'),
      ]
      // Excel only reads umlauts with this mark at the start.
      const content = `\uFEFF${csvOf([head, ...lines])}`
      saveFile(`${t('activity.title')}.csv`, 'text/csv', content)
    })

  const chooseSpan = (next: Span | '') => {
    setSpan(next)
    const since = next && new Date(Date.now() - spans[next] * 24 * 60 * 60_000)
    change({ since: since ? since.toISOString() : any })
  }
  /** The span and not its first moment, so that "last week" is always the last one. */
  const values = Object.fromEntries(
    Object.entries({ ...asked, thing: typed, span }).filter(
      ([key, value]) => value && key !== 'since',
    ),
  )
  const choose = ({ span: next = any, person: whom = any, ...rest }: Record<string, string>) => {
    setTyped(rest.thing ?? any)
    setQuery(rest)
    chooseSpan(next in spans ? (next as Span) : any)
    setPerson(whom)
  }

  const everything = { value: any, label: t('activity.all') } as const
  return (
    <Stage
      title={t('activity.title')}
      description={t('activity.text')}
      actions={
        <>
          <SavedFilters list="activity" now={values} onChoose={choose} />
          <Button icon="download" disabled={entries.length === 0} onClick={() => void save()}>
            {t('activity.export')}
          </Button>
        </>
      }
    >
      <div className={styles.filters}>
        <Select<Span | ''>
          label={t('activity.time')}
          value={span}
          onChange={chooseSpan}
          options={[
            everything,
            ...(['day', 'week', 'month'] as const).map((value) => ({
              value,
              label: t(`activity.spans.${value}`),
            })),
          ]}
        />
        {(people.length > 1 || person !== any) && (
          <Select
            label={t('activity.person')}
            value={person}
            onChange={setPerson}
            options={[everything, ...people.map(({ id, name }) => ({ value: id, label: name }))]}
          />
        )}
        <Select
          label={t('activity.what')}
          value={query.kind ?? any}
          onChange={(kind) => {
            change({ kind })
          }}
          options={[
            everything,
            ...kinds
              .map((value) => ({ value, label: kindName(value) }))
              .sort((one, other) => one.label.localeCompare(other.label, locale)),
          ]}
        />
        <TextField
          label={t('activity.thing')}
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value)
          }}
        />
        {apps.length > 0 && (
          <Select
            label={t('activity.app')}
            value={query.app ?? any}
            onChange={(app) => {
              change({ app })
            }}
            options={[everything, ...apps.map((value) => ({ value, label: appName(value) }))]}
          />
        )}
        <Select
          label={t('activity.from')}
          value={query.from ?? any}
          onChange={(from) => {
            change({ from })
          }}
          options={[
            everything,
            ...places.map((value) => ({ value, label: t(`activity.places.${value}`) })),
          ]}
        />
        <Select
          label={t('activity.result')}
          value={query.result ?? any}
          onChange={(result) => {
            change({ result })
          }}
          options={[
            everything,
            { value: 'done', label: t('activity.results.done') },
            { value: 'failed', label: t('activity.results.failed') },
          ]}
        />
      </div>
      {log.data === undefined ? (
        <Loaded<unknown> from={log}>{() => <SkeletonRows />}</Loaded>
      ) : entries.length === 0 ? (
        <EmptyState
          title={filtered ? t('apps.nothing') : t('home.nothingYet')}
          text={filtered ? t('activity.noneFiltered') : t('activity.none')}
          action={
            filtered && (
              <Button
                onClick={() => {
                  setTyped('')
                  setSpan(any)
                  setQuery({})
                  setPerson(any)
                }}
              >
                {t('apps.clear')}
              </Button>
            )
          }
        />
      ) : (
        <>
          <Table
            label={t('activity.title')}
            entries={entries}
            idOf={({ id }) => id}
            nameOf={({ kind, thing }) => [kindName(kind), thing].filter(Boolean).join(': ')}
            link={({ id }) => (
              <Link to="/activity" search={(before) => ({ ...before, view: id })} />
            )}
            arrangement={arrangement}
            // Not to be sorted: only a part is here, and the newest is what counts.
            columns={[
              {
                id: 'time',
                header: t('activity.time'),
                cell: ({ at }) => agoIn(locale, minutesSince(at)),
              },
              { id: 'person', header: t('activity.person'), cell: personName },
              { id: 'what', header: t('activity.what'), cell: ({ kind }) => kindName(kind) },
              { id: 'thing', header: t('activity.thing'), cell: ({ thing }) => thing },
              {
                id: 'app',
                header: t('activity.app'),
                cell: ({ app }) => appName(app),
                extra: true,
              },
              {
                id: 'from',
                header: t('activity.from'),
                cell: ({ from }) => t(`activity.places.${from}`),
                extra: true,
              },
              {
                id: 'result',
                header: t('activity.result'),
                cell: (entry) => (
                  <Status
                    tone={entry.problem === null ? 'ok' : 'bad'}
                    word={t(`activity.results.${resultOf(entry)}`)}
                  />
                ),
              },
            ]}
          />
          {log.hasNextPage && (
            <div className={styles.more}>
              <Button busy={log.isFetchingNextPage} onClick={() => void log.fetchNextPage()}>
                {t('activity.older')}
              </Button>
            </div>
          )}
        </>
      )}
      {opened ? <EntrySheet entry={opened} /> : view && log.data && <FoundEntry id={view} />}
    </Stage>
  )
}
