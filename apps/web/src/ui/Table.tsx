import {
  createSortedRowModel,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
} from '@tanstack/react-table'
import { cloneElement, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/format'
import { IconButton } from './Button'
import { Checkbox } from './Choice'
import { columnLimits, isShown, ordered, type Arrangement } from './columns'
import { cx } from './cx'
import { Icon } from './Icon'
import { Menu, type MenuGroups } from './Menu'
import { ColumnsDialog } from './onDemand'
import { rem, scaleNow } from './scale'
import styles from './Table.module.css'
import { useSeam } from './useSeam'

const features = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel() })

export interface TableColumn<Entry> {
  id: string
  header: string
  cell: (entry: Entry) => ReactNode
  /** What the column is sorted by. Without it, the column cannot be sorted. */
  sortBy?: (entry: Entry) => string | number | undefined
  /** Numbers stand at the right, so that their digits line up. */
  align?: 'start' | 'end'
  /** Only shows when somebody wants it. */
  extra?: boolean
}

export interface TableProps<Entry> {
  /** What the table lists. Read out. */
  label: string
  columns: readonly TableColumn<Entry>[]
  entries: readonly Entry[]
  idOf: (entry: Entry) => string
  nameOf: (entry: Entry) => string
  sortedBy?: { id: string; desc: boolean }
  /** Opens the entry: a router link without children. The whole row then leads there. */
  link?: (
    entry: Entry,
  ) =>
    | ReactElement<{ className?: string; title?: string | undefined; children?: ReactNode }>
    | undefined
  menu?: (entry: Entry) => MenuGroups
  /** Only if there are actions for several entries at once. */
  /** With it, people can choose the columns, and the table remembers its sorting. */
  arrangement?: { value: Arrangement; onChange: ((next: Arrangement) => void) | undefined }
  selection?: { chosen: ReadonlySet<string>; onChange: (chosen: ReadonlySet<string>) => void }
}

/** The right edge of a column, for the mouse. The dialog does the same by keyboard. */
function Edge({ onWidth }: { onWidth: (width: number, done: boolean) => void }) {
  const edge = useRef<HTMLSpanElement>(null)
  const seam = useSeam({
    widthNow: () => (edge.current?.parentElement?.offsetWidth ?? 0) / scaleNow(),
    limits: columnLimits,
    onWidth,
  })
  return <span ref={edge} className={styles.edge} aria-hidden="true" {...seam} />
}

/** Nothing at all for an entry that nothing can be done with. */
function RowMenu({ name, groups }: { name: string; groups: MenuGroups }) {
  const { t } = useTranslation()
  if (groups.length === 0) return null
  return (
    <Menu
      trigger={
        <IconButton icon="more-horizontal" label={t('ui.actionsFor', { name })} size="small" />
      }
      groups={groups}
    />
  )
}

export function Table<Entry extends object>(props: TableProps<Entry>) {
  const { label, entries, idOf, nameOf, sortedBy, link, menu, selection, arrangement } = props
  const { columns: every } = props
  const now = arrangement?.value ?? {}
  /** Not there if nobody may change it, or nobody would remember it. */
  const arrange = arrangement?.onChange
  const inOrder = ordered(every, now)
  const columns = inOrder.filter((column, place) => isShown(now, column, place))
  const [arranging, setArranging] = useState(false)
  const [dragged, setDragged] = useState<{ id: string; width: number }>()
  const kept = every.some(({ id }) => id === now.sort?.id) ? now.sort : undefined
  const [ownSort, setOwnSort] = useState(kept ?? sortedBy)
  const sort = arrange ? (kept ?? sortedBy) : ownSort
  const widthOf = (id: string) => {
    const width = dragged?.id === id ? dragged.width : now.widths?.[id]
    // All three: a table otherwise makes a column as wide as what is in it.
    return width === undefined
      ? undefined
      : { width: rem(width), minWidth: rem(width), maxWidth: rem(width) }
  }
  const { t } = useTranslation()
  const locale = useLocale()
  const [scrolled, setScrolled] = useState(false)

  const definitions = useMemo(() => {
    const collator = new Intl.Collator(locale, { numeric: true })
    return every.map(({ id, sortBy }): ColumnDef<typeof features, Entry> => ({
      id,
      accessorFn: (entry) => sortBy?.(entry),
      enableSorting: Boolean(sortBy),
      sortUndefined: 'last',
      sortFn: (one, other, column) => {
        const a = one.getValue(column)
        const b = other.getValue(column)
        return typeof a === 'number' && typeof b === 'number'
          ? a - b
          : collator.compare(String(a), String(b))
      },
    }))
  }, [every, locale])

  const table = useTable({
    features,
    columns: definitions,
    data: entries,
    getRowId: idOf,
    enableSortingRemoval: false,
    state: { sorting: sort ? [sort] : [] },
  })

  const all = entries.length > 0 && entries.every((entry) => selection?.chosen.has(idOf(entry)))
  const some = entries.some((entry) => selection?.chosen.has(idOf(entry)))

  const toggle = (id: string, chosen: boolean) => {
    if (!selection) return
    const next = new Set(selection.chosen)
    if (chosen) next.add(id)
    else next.delete(id)
    selection.onChange(next)
  }

  return (
    <div
      className={cx(styles.scroll, scrolled && styles.scrolled)}
      onScroll={(event) => {
        setScrolled(event.currentTarget.scrollLeft > 0)
      }}
    >
      <table className={styles.table} aria-label={label}>
        <thead>
          <tr>
            {selection && (
              <th className={styles.narrow}>
                <Checkbox
                  label={t('ui.selectAll')}
                  hideLabel
                  checked={all}
                  partly={some && !all}
                  onChange={(chosen) => {
                    selection.onChange(new Set(chosen ? entries.map(idOf) : []))
                  }}
                />
              </th>
            )}
            {columns.map((column) => {
              const model = table.getColumn(column.id)
              const sorted = model?.getIsSorted() ?? false
              return (
                <th
                  key={column.id}
                  scope="col"
                  className={cx(column.align === 'end' && styles.end)}
                  style={widthOf(column.id)}
                  {...(sorted && { 'aria-sort': sorted === 'asc' ? 'ascending' : 'descending' })}
                >
                  {column.sortBy ? (
                    <button
                      type="button"
                      className={cx(styles.sort, sorted && styles.sorted)}
                      onClick={() => {
                        const next = { id: column.id, desc: sorted === 'asc' }
                        setOwnSort(next)
                        arrange?.({ ...now, sort: next })
                      }}
                    >
                      {column.header}
                      {sorted && (
                        <Icon name={sorted === 'asc' ? 'chevron-up' : 'chevron-down'} size={16} />
                      )}
                    </button>
                  ) : (
                    column.header
                  )}
                  {arrange && (
                    <Edge
                      onWidth={(width, done) => {
                        setDragged(done ? undefined : { id: column.id, width })
                        if (!done) return
                        arrange({
                          ...now,
                          widths: { ...now.widths, [column.id]: width },
                        })
                      }}
                    />
                  )}
                </th>
              )
            })}
            {(menu ?? arrange) && (
              <th className={styles.narrow}>
                {arrange ? (
                  <IconButton
                    icon="sliders"
                    size="small"
                    label={t('ui.columns')}
                    onClick={() => {
                      setArranging(true)
                    }}
                  />
                ) : (
                  <span className="visuallyHidden">{t('ui.actions')}</span>
                )}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {table.getRowModel().rows.map(({ id, original: entry }) => (
            <tr
              key={id}
              className={styles.row}
              data-selected={selection?.chosen.has(id) ? '' : undefined}
            >
              {selection && (
                <td className={styles.narrow}>
                  <div className={styles.control}>
                    <Checkbox
                      label={nameOf(entry)}
                      hideLabel
                      checked={selection.chosen.has(id)}
                      onChange={(chosen) => {
                        toggle(id, chosen)
                      }}
                    />
                  </div>
                </td>
              )}
              {columns.map((column, index) => {
                const target = index === 0 ? link?.(entry) : undefined
                const cell = column.cell(entry)
                return (
                  <td
                    key={column.id}
                    className={cx(
                      column.align === 'end' && styles.end,
                      now.widths?.[column.id] !== undefined && styles.cut,
                    )}
                    style={widthOf(column.id)}
                  >
                    {target
                      ? cloneElement(target, {
                          className: styles.open ?? '',
                          title: typeof cell === 'string' ? cell : undefined,
                          children: cell,
                        })
                      : cell}
                  </td>
                )
              })}
              {!menu && arrange && <td />}
              {menu && (
                <td className={styles.narrow}>
                  <div className={styles.control}>
                    <RowMenu name={nameOf(entry)} groups={menu(entry)} />
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {arrange && (
        <ColumnsDialog
          open={arranging}
          onClose={() => {
            setArranging(false)
          }}
          columns={inOrder}
          value={now}
          onChange={arrange}
        />
      )}
    </div>
  )
}
