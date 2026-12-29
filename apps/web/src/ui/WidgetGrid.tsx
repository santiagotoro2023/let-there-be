import { DragDropProvider } from '@dnd-kit/react'
import { Accessibility } from '@dnd-kit/dom'
import { isSortable, useSortable } from '@dnd-kit/react/sortable'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from './Button'
import { cx } from './cx'
import { Menu, type MenuGroups } from './Menu'
import styles from './WidgetGrid.module.css'

export interface WidgetSize {
  w: 1 | 2 | 3 | 4
  h: 1 | 2 | 3
}

export interface Widget {
  id: string
  title: string
  size: WidgetSize
  /** The sizes it can have. */
  sizes: readonly WidgetSize[]
  /** Says why it cannot be removed right now. */
  keep?: string
  onSettings?: () => void
  content: ReactNode
}

interface WidgetGridProps {
  label: string
  widgets: readonly Widget[]
  editing: boolean
  onMove: (from: number, to: number) => void
  onResize: (id: string, size: WidgetSize) => void
  onRemove: (id: string) => void
}

interface TileProps extends Omit<WidgetGridProps, 'label' | 'widgets'> {
  widget: Widget
  index: number
  last: boolean
}

function Tile({ widget, index, last, editing, onMove, onResize, onRemove }: TileProps) {
  const { t } = useTranslation()
  const { id, title, size, sizes, keep, onSettings, content } = widget
  const { ref, handleRef, isDragging } = useSortable({ id, index, disabled: !editing })
  const move = (to: number) => () => {
    onMove(index, to)
  }
  const groups: MenuGroups = [
    ...(onSettings
      ? [{ entries: [{ label: t('ui.settings'), icon: 'gear' as const, onSelect: onSettings }] }]
      : []),
    ...(sizes.length > 1
      ? [
          {
            label: t('ui.size'),
            entries: sizes.map(({ w, h }) => ({
              label: t('ui.sizeOf', { w, h }),
              disabled: w === size.w && h === size.h,
              onSelect: () => {
                onResize(id, { w, h })
              },
            })),
          },
        ]
      : []),
    {
      // The same as dragging, for the keyboard and for steady hands.
      entries: [
        {
          label: t('ui.earlier'),
          icon: 'arrow-left',
          disabled: index === 0,
          onSelect: move(index - 1),
        },
        { label: t('ui.later'), icon: 'arrow-right', disabled: last, onSelect: move(index + 1) },
      ],
    },
    {
      entries: [
        {
          label: keep ?? t('ui.remove'),
          icon: 'trash',
          destructive: !keep,
          disabled: Boolean(keep),
          onSelect: () => {
            onRemove(id)
          },
        },
      ],
    },
  ]
  return (
    <li
      ref={ref}
      className={cx(styles.widget, editing && styles.editing, isDragging && styles.moving)}
      style={{ gridColumn: `span ${String(size.w)}`, gridRow: `span ${String(size.h)}` }}
    >
      <div className={styles.head}>
        <h2 className={styles.title}>{title}</h2>
        {editing && (
          <>
            <IconButton
              ref={handleRef}
              icon="menu"
              label={t('ui.moveIt', { name: title })}
              size="small"
              className={styles.handle}
            />
            <Menu
              trigger={
                <IconButton
                  icon="more-horizontal"
                  label={t('ui.actionsFor', { name: title })}
                  size="small"
                />
              }
              groups={groups}
            />
          </>
        )}
      </div>
      <div className={styles.body}>{content}</div>
    </li>
  )
}

/** Cards in four columns, which a person can move, resize and remove while editing. */
export function WidgetGrid({ label, widgets, onMove, ...rest }: WidgetGridProps) {
  const { t } = useTranslation()
  const [news, setNews] = useState('')
  const moveTo = (from: number, to: number) => {
    onMove(from, to)
    setNews(t('ui.movedTo', { name: widgets[from]?.title, place: to + 1, count: widgets.length }))
  }
  return (
    <DragDropProvider
      // It would turn every widget into a button around other buttons and speak English only.
      plugins={(defaults) => defaults.filter((plugin) => plugin !== Accessibility)}
      onDragEnd={({ canceled, operation: { source } }) => {
        if (canceled || !isSortable(source) || source.initialIndex === source.index) return
        moveTo(source.initialIndex, source.index)
      }}
    >
      <ul className={styles.grid} aria-label={label}>
        {widgets.map((widget, index) => (
          <Tile
            key={widget.id}
            widget={widget}
            index={index}
            last={index === widgets.length - 1}
            onMove={moveTo}
            {...rest}
          />
        ))}
      </ul>
      <p className="visuallyHidden" aria-live="polite">
        {news}
      </p>
    </DragDropProvider>
  )
}
