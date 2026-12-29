import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { agoIn, useLocale } from '../../i18n/format'
import { useActivity, type Activity } from '../../sample/activity'
import { useHouse } from '../../sample/house'
import { Button, Card, EmptyState, Row, Select, Sheet, Status, Table } from '../../ui'
import styles from './activity.module.css'

const any = ''

/** Quotes every field, so that a name with a comma or a quote stays one field. */
const csvOf = (lines: readonly (readonly string[])[]): string =>
  lines
    .map((line) => line.map((field) => `"${field.replaceAll('"', '""')}"`).join(','))
    .join('\r\n')

/** Who did what (docs/SCREENS.md section 8). Nothing here can be changed. */
export function ActivityPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const { appOf } = useHouse()
  const all = useActivity()
  const [person, setPerson] = useState(any)
  const [app, setApp] = useState(any)
  const [result, setResult] = useState<'' | Activity['result']>(any)
  const { view } = useSearch({ strict: false })
  const navigate = useNavigate()
  const opened = all.find(({ id }) => id === view)

  const personOf = (one: Activity) => one.person || t('home.byItself')
  const nameOf = (id: string) => appOf(id)?.name ?? id
  const what = (one: Activity) => t(`activity.kinds.${one.kind}`)
  const shown = all.filter(
    (one) =>
      (person === any || personOf(one) === person) &&
      (app === any || one.app === app) &&
      (result === any || one.result === result),
  )
  const filtered = person !== any || app !== any || result !== any
  const persons = [...new Set(all.map(personOf))].sort()
  const apps = [...new Set(all.map((one) => one.app))].sort()

  const save = () => {
    const now = Date.now()
    const csv = csvOf([
      [
        t('activity.time'),
        t('activity.person'),
        t('activity.what'),
        t('activity.thing'),
        t('activity.app'),
        t('activity.from'),
        t('activity.result'),
      ],
      ...shown.map((one) => [
        new Date(now - one.minutesAgo * 60_000).toISOString(),
        personOf(one),
        what(one),
        one.thing,
        nameOf(one.app),
        t(`activity.places.${one.from}`),
        t(`activity.results.${one.result}`),
      ]),
    ])
    const link = document.createElement('a')
    // Excel only reads umlauts with this mark at the start.
    link.href = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv' }))
    link.download = `${t('activity.title')}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  return (
    <Stage
      title={t('activity.title')}
      description={t('activity.text')}
      actions={
        <Button icon="download" disabled={shown.length === 0} onClick={save}>
          {t('activity.export')}
        </Button>
      }
    >
      {all.length === 0 ? (
        <EmptyState title={t('home.nothingYet')} text={t('activity.none')} />
      ) : (
        <>
          <div className={styles.filters}>
            <Select
              label={t('activity.person')}
              value={person}
              onChange={setPerson}
              options={[
                { value: any, label: t('activity.all') },
                ...persons.map((value) => ({ value, label: value })),
              ]}
            />
            <Select
              label={t('activity.app')}
              value={app}
              onChange={setApp}
              options={[
                { value: any, label: t('activity.all') },
                ...apps.map((value) => ({ value, label: nameOf(value) })),
              ]}
            />
            <Select
              label={t('activity.result')}
              value={result}
              onChange={setResult}
              options={[
                { value: any, label: t('activity.all') },
                { value: 'done', label: t('activity.results.done') },
                { value: 'failed', label: t('activity.results.failed') },
              ]}
            />
          </div>
          {shown.length === 0 ? (
            <EmptyState
              title={t('apps.nothing')}
              text={t('activity.noneFiltered')}
              action={
                filtered && (
                  <Button
                    onClick={() => {
                      setPerson(any)
                      setApp(any)
                      setResult(any)
                    }}
                  >
                    {t('apps.clear')}
                  </Button>
                )
              }
            />
          ) : (
            <Table
              label={t('activity.title')}
              entries={shown}
              idOf={({ id }) => id}
              nameOf={(one) => `${what(one)}: ${one.thing}`}
              sortedBy={{ id: 'time', desc: false }}
              link={({ id }) => <Link to="/activity" search={{ view: id }} />}
              columns={[
                {
                  id: 'time',
                  header: t('activity.time'),
                  cell: ({ minutesAgo }) => agoIn(locale, minutesAgo),
                  sortBy: ({ minutesAgo }) => minutesAgo,
                },
                { id: 'person', header: t('activity.person'), cell: personOf, sortBy: personOf },
                { id: 'what', header: t('activity.what'), cell: what, sortBy: what },
                {
                  id: 'thing',
                  header: t('activity.thing'),
                  cell: ({ thing }) => thing,
                  sortBy: ({ thing }) => thing,
                },
                {
                  id: 'result',
                  header: t('activity.result'),
                  cell: (one) => (
                    <Status
                      tone={one.result === 'done' ? 'ok' : 'bad'}
                      word={t(`activity.results.${one.result}`)}
                    />
                  ),
                  sortBy: (one) => one.result,
                },
              ]}
            />
          )}
        </>
      )}
      {opened && (
        <Sheet
          open
          onClose={() => {
            void navigate({ to: '/activity' })
          }}
          title={what(opened)}
          description={opened.thing}
        >
          <Card>
            <Row title={t('activity.time')} value={agoIn(locale, opened.minutesAgo)} />
            <Row title={t('activity.person')} value={personOf(opened)} />
            <Row title={t('activity.app')} value={nameOf(opened.app)} />
            <Row title={t('activity.from')} value={t(`activity.places.${opened.from}`)} />
            <Row title={t('activity.result')} value={t(`activity.results.${opened.result}`)} />
          </Card>
        </Sheet>
      )}
    </Stage>
  )
}
