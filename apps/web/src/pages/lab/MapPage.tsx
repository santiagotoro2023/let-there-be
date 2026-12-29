import { Link } from '@tanstack/react-router'
import { useState, type ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { useLocale } from '../../i18n/format'
import { useHouse } from '../../sample/house'
import { hosts, libraries, runsOn, useGuests } from '../../sample/lab'
import { MachinesPanel } from '../../services/proxmox/MachinesPanel'
import { buttonClass, Card, cx, IconButton, Section } from '../../ui'
import { neededBy, stopsWith, type Thing } from './graph'
import styles from './lab.module.css'

const columns = ['outside', 'gateway', 'addresses', 'apps', 'machines', 'ground'] as const

/** Measures of the drawing in pixels. The boxes in lab.module.css have the same. */
const box = 40
const gap = 12

type Opens = ReactElement | undefined

/** How it all belongs together, and what stops with what. */
export function MapPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const { allApps } = useHouse()
  const guests = useGuests()
  const [chosen, setChosen] = useState<string>()

  const placed = allApps.filter(({ id }) => id in runsOn && id !== 'nginx')
  const things: (Thing & { opens?: Opens; full?: string })[] = [
    { id: 'internet', name: 'Internet', column: 0, needs: [] },
    {
      id: 'nginx',
      name: 'NGINX',
      column: 1,
      needs: ['guest-101'],
      opens: <Link to="/a/$app" params={{ app: 'nginx' }} />,
    },
    ...placed.map(({ id, address }) => ({
      id: `address-${id}`,
      // The domain is the same for all, and the beginning is what tells them apart.
      name: address.split('.')[0] ?? address,
      full: address,
      column: 2,
      needs: ['nginx', `app-${id}`],
      opens: <Link to="/a/$app/site/$site" params={{ app: 'nginx', site: address }} />,
    })),
    ...placed.map(({ id, name }) => ({
      id: `app-${id}`,
      name,
      column: 3,
      needs: [
        `guest-${runsOn[id]?.guest ?? ''}`,
        ...(runsOn[id]?.libraries ?? []).map((library) => `library-${library}`),
      ],
      opens: <Link to="/a/$app" params={{ app: id }} />,
    })),
    ...guests.map(({ id, name, host }) => ({
      id: `guest-${id}`,
      name,
      column: 4,
      needs: [`host-${host}`],
      opens: <Link to="/a/$app/vm/$vm" params={{ app: 'proxmox', vm: id }} />,
    })),
    ...hosts.map(({ id }) => ({
      id: `host-${id}`,
      name: id,
      column: 5,
      needs: [],
      opens: <Link to="/lab/hosts" />,
    })),
    ...libraries.map(({ id, name }) => ({ id: `library-${id}`, name, column: 5, needs: [] })),
  ]

  const inColumn = columns.map((_, column) => things.filter((thing) => thing.column === column))
  const rows = Math.max(...inColumn.map((inside) => inside.length))
  const height = rows * (box + gap) - gap
  /** The boxes of a column stand in the middle of the height. */
  const middleOf = (thing: Thing): number => {
    const inside = inColumn[thing.column] ?? []
    const first = (height - (inside.length * (box + gap) - gap)) / 2
    return first + inside.indexOf(thing) * (box + gap) + box / 2
  }

  const needs = chosen ? neededBy(things, chosen) : new Set<string>()
  const stops = chosen ? stopsWith(things, chosen) : new Set<string>()
  const bright = (id: string) => !chosen || id === chosen || needs.has(id) || stops.has(id)
  const selected = things.find(({ id }) => id === chosen)
  const list = (ids: ReadonlySet<string>) =>
    new Intl.ListFormat(locale, { type: 'conjunction' }).format(
      things.filter(({ id }) => ids.has(id)).map(({ name, full }) => full ?? name),
    )

  const lines = [
    ...things.flatMap((from) =>
      from.needs.map((id) => ({ from, to: things.find((thing) => thing.id === id) })),
    ),
    { from: things[0], to: things[1] },
  ].flatMap(({ from, to }) => {
    if (!from || !to) return []
    const [left, right] = from.column < to.column ? [from, to] : [to, from]
    // A line across a whole column is only drawn if it belongs to the answer.
    const far = right.column - left.column > 1
    const lit = chosen !== undefined && bright(left.id) && bright(right.id)
    return far && !lit ? [] : [{ left, right, lit }]
  })

  return (
    <>
      <MachinesPanel />
      <Stage title={t('map.title')} description={t('map.text')} width="full">
        <div className={styles.answer} aria-live="polite">
          {selected ? (
            <Card className={styles.answerCard}>
              <div className={styles.words}>
                <p className={styles.strong}>
                  {stops.size > 0
                    ? t('map.stops', {
                        name: selected.full ?? selected.name,
                        names: list(stops),
                        count: stops.size,
                      })
                    : t('map.stopsNothing', { name: selected.full ?? selected.name })}
                </p>
                {needs.size > 0 && <p>{t('map.needs', { names: list(needs) })}</p>}
              </div>
              {selected.opens && (
                <selected.opens.type
                  {...(selected.opens.props as object)}
                  className={buttonClass({ size: 'small' })}
                >
                  {t('map.open', { name: selected.full ?? selected.name })}
                </selected.opens.type>
              )}
              <IconButton
                icon="close"
                size="small"
                label={t('map.clear')}
                onClick={() => {
                  setChosen(undefined)
                }}
              />
            </Card>
          ) : (
            <Card className={styles.answerCard}>
              <p className={styles.words}>{t('map.choose')}</p>
            </Card>
          )}
        </div>
        <Section title={t('map.whole')}>
          <div className={styles.scroller} tabIndex={0} role="group" aria-label={t('map.title')}>
            <div className={styles.map}>
              <div className={styles.columnHeads}>
                {columns.map((column) => (
                  <span key={column}>{t(`map.columns.${column}`)}</span>
                ))}
              </div>
              <div className={styles.drawing} style={{ height }}>
                <svg className={styles.lines} aria-hidden="true">
                  {lines.map(({ left, right, lit }) => (
                    <line
                      key={`${left.id} ${right.id}`}
                      className={cx(styles.edge, lit && styles.lit, chosen && !lit && styles.pale)}
                      x1={`${String((left.column * 100) / columns.length + 15)}%`}
                      y1={middleOf(left)}
                      x2={`${String((right.column * 100) / columns.length)}%`}
                      y2={middleOf(right)}
                    />
                  ))}
                </svg>
                {things.map((thing) => (
                  <button
                    key={thing.id}
                    type="button"
                    className={cx(styles.box, !bright(thing.id) && styles.aside)}
                    style={{
                      left: `${String((thing.column * 100) / columns.length)}%`,
                      top: middleOf(thing) - box / 2,
                    }}
                    aria-pressed={thing.id === chosen}
                    title={thing.name}
                    onClick={() => {
                      setChosen(thing.id === chosen ? undefined : thing.id)
                    }}
                  >
                    <span>{thing.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Section>
      </Stage>
    </>
  )
}
