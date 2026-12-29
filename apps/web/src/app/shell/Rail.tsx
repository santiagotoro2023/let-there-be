import {
  cloneElement,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { ContextMenu, Icon, Menu, Sorting, Tooltip, type IconName, type MenuGroups } from '../../ui'
import { Logo } from './Logo'
import styles from './Shell.module.css'

export interface RailEntry {
  id: string
  label: string
  icon: IconName
  /** Instead of the icon: the logo of a pinned app. */
  tile?: ReactNode
  keys?: readonly string[] | undefined
  /** Counted on the icon, for example open alerts. */
  count?: number
  /** A router link or a button without children. */
  render: ReactElement<{ className?: string; 'aria-label'?: string; children?: ReactNode }>
  /** Can be put in another place by the person. */
  movable?: boolean
  /** More that a right-click offers. */
  menu?: MenuGroups
  /** What a group holds. The rail with names can show it below the group. */
  inside?: readonly RailEntry[]
  isOpen?: boolean
  onUnfold?: (open: boolean) => void
  /** The same from the "More" menu. */
  open: () => void
}

function Entry({ entry, names }: { entry: RailEntry; names: boolean }) {
  const { label, icon, tile, keys, count } = entry
  const target = cloneElement(entry.render, {
    className: styles.entry ?? '',
    // Where the name shows, it is the name. Repeating it would clash with the letter in its tile.
    ...(count ? { 'aria-label': `${label}, ${String(count)}` } : !names && { 'aria-label': label }),
    children: (
      <>
        {tile ?? <Icon name={icon} />}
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
  onMove?: ((from: number, to: number) => void) | undefined
}) {
  const { t } = useTranslation()
  return (
    <ContextMenu
      trigger={
        // A link has a drag of its own in the browser, which would win.
        <div
          data-sort={entry.id}
          className={styles.movable}
          onDragStart={(event) => {
            event.preventDefault()
          }}
        >
          <Entry entry={entry} names={names} />
          {names && entry.inside && entry.onUnfold && (
            <button
              type="button"
              className={styles.unfold}
              aria-label={t('shell.unfold', { name: entry.label })}
              aria-expanded={Boolean(entry.isOpen)}
              onClick={() => entry.onUnfold?.(!entry.isOpen)}
            >
              <Icon name={entry.isOpen ? 'chevron-up' : 'chevron-down'} size={16} />
            </button>
          )}
          {names && entry.isOpen && entry.inside && (
            <div className={styles.unfolded} role="group" aria-label={entry.label}>
              {entry.inside.map((one) => (
                <Entry key={one.id} entry={one} names />
              ))}
            </div>
          )}
        </div>
      }
      groups={[
        ...(entry.menu ?? []),
        {
          entries: [
            {
              label: t('shell.up'),
              icon: 'arrow-up',
              disabled: index === 0 || !onMove,
              onSelect: () => {
                onMove?.(index, index - 1)
              },
            },
            {
              label: t('shell.down'),
              icon: 'arrow-down',
              disabled: last || !onMove,
              onSelect: () => {
                onMove?.(index, index + 1)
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
  const lines = main.map(({ inside = [], isOpen }) => (names && isOpen ? 1 + inside.length : 1))
  /** The line at which each entry ends. */
  const ends = lines.map((_, index) => lines.slice(0, index + 1).reduce((sum, one) => sum + one, 0))
  const all = ends.at(-1) ?? 0
  const { list, room } = useRoom(all)
  // The last line is for "More", if not everything has room.
  const cut = all <= room ? main.length : ends.filter((end) => end <= room - 1).length
  const shown = main.slice(0, cut)
  const rest = main.slice(cut)
  const [news, setNews] = useState('')
  /** The mouse was here once. Before that, nobody drags. */
  const [near, setNear] = useState(false)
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
      <div
        ref={list}
        className={`${styles.group ?? ''} ${styles.main ?? ''}`}
        data-tour="sidebar"
        onPointerEnter={() => {
          setNear(true)
        }}
      >
        {shown.map((entry) =>
          entry.movable ? (
            <MovableEntry
              key={entry.id}
              entry={entry}
              names={names}
              index={movable.indexOf(entry)}
              last={movable.at(-1) === entry}
              onMove={onOrder && move}
            />
          ) : (
            <Entry key={entry.id} entry={entry} names={names} />
          ),
        )}
        {near && onOrder && (
          <Sorting
            list={list}
            ids={shown.filter((entry) => entry.movable).map(({ id }) => id)}
            onMove={move}
          />
        )}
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
