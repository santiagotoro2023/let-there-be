import { Accessibility, PointerActivationConstraints, PointerSensor } from '@dnd-kit/dom'
import { DragDropProvider } from '@dnd-kit/react'
import { isSortable, useSortable } from '@dnd-kit/react/sortable'
import {
  cloneElement,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { ContextMenu, cx, Icon, Menu, Tooltip, type IconName } from '../../ui'
import { Logo } from './Logo'
import styles from './Shell.module.css'

export interface RailEntry {
  id: string
  label: string
  icon: IconName
  keys?: readonly string[]
  /** Counted on the icon, for example open alerts. */
  count?: number
  /** A router link or a button without children. */
  render: ReactElement<{ className?: string; 'aria-label'?: string; children?: ReactNode }>
  /** Can be put in another place by the person. */
  movable?: boolean
  /** The same from the "More" menu. */
  open: () => void
}

function Entry({ entry, names }: { entry: RailEntry; names: boolean }) {
  const { label, icon, keys, count } = entry
  const target = cloneElement(entry.render, {
    className: styles.entry ?? '',
    'aria-label': count ? `${label}, ${String(count)}` : label,
    children: (
      <>
        <Icon name={icon} />
        {names && <span className={styles.name}>{label}</span>}
        {count ? (
          <span className={styles.badge} aria-hidden="true">
            {count > 99 ? '99+' : count}
          </span>
        ) : null}
      </>
    ),
  })
  if (names) return target
  return (
    <Tooltip text={label} side="right" {...(keys && { keys })}>
      {target}
    </Tooltip>
  )
}

// By default, nothing starts on a link. Here it does after a few pixels, so that a click stays a click.
const sensors = [
  PointerSensor.configure({
    activationConstraints: [new PointerActivationConstraints.Distance({ value: 6 })],
    preventActivation: () => false,
  }),
]

/** Dragged with the mouse. Right-click and the menu key offer the same. */
function MovableEntry({
  entry,
  names,
  index,
  last,
  onMove,
}: {
  entry: RailEntry
  names: boolean
  index: number
  last: boolean
  onMove: (from: number, to: number) => void
}) {
  const { t } = useTranslation()
  const { ref, isDragging } = useSortable({ id: entry.id, index, sensors })
  return (
    <ContextMenu
      trigger={
        // A link has a drag of its own in the browser, which would win.
        <div
          ref={ref}
          className={cx(isDragging && styles.moving)}
          onDragStart={(event) => {
            event.preventDefault()
          }}
        >
          <Entry entry={entry} names={names} />
        </div>
      }
      groups={[
        {
          entries: [
            {
              label: t('shell.up'),
              icon: 'arrow-up',
              disabled: index === 0,
              onSelect: () => {
                onMove(index, index - 1)
              },
            },
            {
              label: t('shell.down'),
              icon: 'arrow-down',
              disabled: last,
              onSelect: () => {
                onMove(index, index + 1)
              },
            },
          ],
        },
      ]}
    />
  )
}

/** How many entries have room. The rail never scrolls. */
function useRoom(count: number) {
  const list = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(count)
  useLayoutEffect(() => {
    const element = list.current
    if (!element) return
    const measure = () => {
      const { rowGap } = getComputedStyle(element)
      const gap = Number.parseFloat(rowGap)
      const height = element.firstElementChild?.getBoundingClientRect().height ?? 40
      setRoom(Math.max(1, Math.floor((element.clientHeight + gap) / (height + gap))))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [])
  return { list, room }
}

interface RailProps {
  home: ReactElement<{ 'aria-label'?: string; children?: ReactNode }>
  main: readonly RailEntry[]
  foot: readonly RailEntry[]
  names?: boolean
  /** The new order of the movable entries. */
  onOrder?: (ids: readonly string[]) => void
}

export function Rail({ home, main, foot, names = false, onOrder }: RailProps) {
  const { t } = useTranslation()
  const { list, room } = useRoom(main.length)
  const fits = main.length <= room
  const shown = fits ? main : main.slice(0, room - 1)
  const rest = fits ? [] : main.slice(room - 1)
  const [news, setNews] = useState('')
  const movable = main.filter((entry) => entry.movable)
  const move = (from: number, to: number) => {
    const ids = movable.map(({ id }) => id)
    const [id] = ids.splice(from, 1)
    if (id === undefined) return
    ids.splice(to, 0, id)
    onOrder?.(ids)
    setNews(t('ui.movedTo', { name: movable[from]?.label, place: to + 1, count: movable.length }))
  }

  return (
    <nav className={styles.rail} aria-label={t('shell.navigation')}>
      <div className={styles.brand}>
        {cloneElement(home, { 'aria-label': t('home.title'), children: <Logo /> })}
      </div>
      <div ref={list} className={`${styles.group ?? ''} ${styles.main ?? ''}`} data-tour="sidebar">
        <DragDropProvider
          // It speaks English only and makes a button out of every entry.
          plugins={(defaults) => defaults.filter((plugin) => plugin !== Accessibility)}
          onDragEnd={({ canceled, operation: { source } }) => {
            if (canceled || !isSortable(source) || source.initialIndex === source.index) return
            move(source.initialIndex, source.index)
          }}
        >
          {shown.map((entry) =>
            entry.movable && onOrder ? (
              <MovableEntry
                key={entry.id}
                entry={entry}
                names={names}
                index={movable.indexOf(entry)}
                last={movable.at(-1) === entry}
                onMove={move}
              />
            ) : (
              <Entry key={entry.id} entry={entry} names={names} />
            ),
          )}
        </DragDropProvider>
        {rest.length > 0 && (
          <Menu
            side="right"
            align="start"
            groups={[
              {
                entries: rest.map(({ label, icon, keys, open }) => ({
                  label,
                  icon,
                  onSelect: open,
                  ...(keys && { keys }),
                })),
              },
            ]}
            trigger={
              <button type="button" className={styles.entry} aria-label={t('shell.more')}>
                <Icon name="more-horizontal" />
                {names && <span className={styles.name}>{t('shell.more')}</span>}
              </button>
            }
          />
        )}
      </div>
      <div className={styles.group}>
        {foot.map((entry) => (
          <Entry key={entry.id} entry={entry} names={names} />
        ))}
      </div>
      <p className="visuallyHidden" aria-live="polite">
        {news}
      </p>
    </nav>
  )
}
