import {
  cloneElement,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Icon, Menu, Tooltip, type IconName } from '../../ui'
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
}

export function Rail({ home, main, foot, names = false }: RailProps) {
  const { t } = useTranslation()
  const { list, room } = useRoom(main.length)
  const fits = main.length <= room
  const shown = fits ? main : main.slice(0, room - 1)
  const rest = fits ? [] : main.slice(room - 1)

  return (
    <nav className={styles.rail} aria-label={t('shell.navigation')}>
      <div className={styles.brand}>
        {cloneElement(home, { 'aria-label': t('home.title'), children: <Logo /> })}
      </div>
      <div ref={list} className={`${styles.group ?? ''} ${styles.main ?? ''}`} data-tour="sidebar">
        {shown.map((entry) => (
          <Entry key={entry.id} entry={entry} names={names} />
        ))}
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
    </nav>
  )
}
