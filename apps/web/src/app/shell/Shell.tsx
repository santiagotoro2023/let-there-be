import type { ComponentProps, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Artwork } from '../../art/Artwork'
import { pictureOf, pictureUrl, type Background } from '../../art/pictures'
import { cx, Icon, type IconName } from '../../ui'
import { useToday } from '../useToday'
import styles from './Shell.module.css'

interface ShellProps {
  rail: ReactNode
  /** Chips at the right end of the status bar. */
  status: ReactNode
  /** What is wrong with the connection, at the left end. */
  trouble?: string | undefined
  background: Background
  accent: string
  size?: string
  names?: boolean
  /** Something that has to be answered, over every page. */
  banner?: ReactNode
  /** Beside the page: the helper. */
  side?: ReactNode
  children: ReactNode
}

/** The window: artwork, rail, frame and status bar (DESIGN.md section 6). */
export function Shell(props: ShellProps) {
  const { rail, status, trouble, background, accent, size, names, banner, side, children } = props
  const picture = pictureOf(background, useToday())
  const { t } = useTranslation()
  return (
    <div className={styles.window} data-names={names ? '' : undefined}>
      <a className={styles.skip} href="#stage">
        {t('shell.skip')}
      </a>
      {picture && <Artwork url={pictureUrl(picture)} accent={accent} {...(size && { size })} />}
      {rail}
      <div className={styles.frame}>
        {banner && <div className={styles.banner}>{banner}</div>}
        <div className={styles.inside}>
          {children}
          {side}
        </div>
      </div>
      <footer className={styles.statusBar}>
        <div className={styles.statusLeft} role="status">
          {trouble}
        </div>
        {status}
      </footer>
    </div>
  )
}

/** Opens something useful. An entry without a function does not belong into the status bar. */
export function StatusChip({
  icon,
  children,
  className,
  ...rest
}: ComponentProps<'button'> & { icon?: IconName }) {
  return (
    <button type="button" {...rest} className={cx(styles.chip, className)}>
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  )
}
