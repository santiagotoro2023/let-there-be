import {
  createSortedRowModel,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
} from '@tanstack/react-table'
import { cloneElement, useMemo, useState, type ReactElement, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/format'
import { IconButton } from './Button'
import { Checkbox } from './Choice'
import { cx } from './cx'
import { Icon } from './Icon'
import { Menu, type MenuGroups } from './Menu'
import styles from './Table.module.css'

const features = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel() })

export interface TableColumn<Entry> {
  id: string
  header: string
  cell: (entry: Entry) => ReactNode
  /** What the column is sorted by. Without it, the column cannot be sorted. */
  sortBy?: (entry: Entry) => string | number | undefined
  /** Numbers stand at the right, so that their digits line up. */
  align?: 'start' | 'end'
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
  link?: (entry: Entry) => ReactElement<{ className?: string; children?: ReactNode }> | undefined
  menu?: (entry: Entry) => MenuGroups
  /** Only if there are actions for several entries at once. */
  selection?: { chosen: ReadonlySet<string>; onChange: (chosen: ReadonlySet<string>) => void }
}

export function Table<Entry extends object>(props: TableProps<Entry>) {
  const { label, columns, entries, idOf, nameOf, sortedBy, link, menu, selection } = props
  const { t } = useTranslation()
  const locale = useLocale()
  const [scrolled, setScrolled] = useState(false)

  const definitions = useMemo(() => {
    const collator = new Intl.Collator(locale, { numeric: true })
    return columns.map(({ id, sortBy }): ColumnDef<typeof features, Entry> => ({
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
  }, [columns, locale])

  const table = useTable({
    features,
    columns: definitions,
    data: entries,
    getRowId: idOf,
    enableSortingRemoval: false,
    initialState: { sorting: sortedBy ? [sortedBy] : [] },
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
                  {...(sorted && { 'aria-sort': sorted === 'asc' ? 'ascending' : 'descending' })}
                >
                  {column.sortBy ? (
                    <button
                      type="button"
                      className={cx(styles.sort, sorted && styles.sorted)}
                      onClick={() => {
                        model?.toggleSorting(sorted === 'asc')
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
                </th>
              )
            })}
            {menu && (
              <th className={styles.narrow}>
                <span className="visuallyHidden">{t('ui.actions')}</span>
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
                return (
                  <td key={column.id} className={cx(column.align === 'end' && styles.end)}>
                    {target
                      ? cloneElement(target, {
                          className: styles.open ?? '',
                          children: column.cell(entry),
                        })
                      : column.cell(entry)}
                  </td>
                )
              })}
              {menu && (
                <td className={styles.narrow}>
                  <div className={styles.control}>
                    <Menu
                      trigger={
                        <IconButton
                          icon="more-horizontal"
                          label={t('ui.actionsFor', { name: nameOf(entry) })}
                          size="small"
                        />
                      }
                      groups={menu(entry)}
                    />
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
