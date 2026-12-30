import { cloneElement, type ReactElement, type ReactNode } from 'react'
import { IconButton } from './Button'
import { Card } from './Card'
import { cx } from './cx'
import { Icon } from './Icon'
import type { IconName } from './icons'
import styles from './Row.module.css'

interface LogoTileProps {
  name: string
  /** Address of a drawing of 16 by 16 pixels. It takes the colour of the text. */
  logo?: string | undefined
  /** What somebody has chosen in its place: one of our icons, or a picture of theirs. */
  icon?: IconName | undefined
  picture?: string | undefined
  /** 50px in directories, 32px in the list panel, and without a tile among icons. */
  size?: 'icon' | 'small' | 'normal' | 'large'
}

/** An app's logo in our pixels (DESIGN.md section 8), or the first letter of its name. */
export function LogoTile({ name, logo, icon, picture, size = 'normal' }: LogoTileProps) {
  return (
    <span className={cx(styles.tile, size !== 'normal' && styles[size])} aria-hidden="true">
      {picture ? (
        <img className={styles.picture} src={picture} alt="" />
      ) : icon ? (
        <Icon name={icon} size={size === 'icon' ? 20 : size === 'small' ? 16 : 24} />
      ) : logo ? (
        <span className={styles.logo} style={{ maskImage: `url("${logo}")` }} />
      ) : (
        name.slice(0, 1).toUpperCase()
      )}
    </span>
  )
}

export interface RowProps {
  title: string
  description?: ReactNode
  /** An icon, or a `LogoTile`. */
  icon?: IconName
  tile?: ReactNode
  /** Text at the right end. */
  value?: ReactNode
  /** Buttons, switches or a status at the right end. */
  end?: ReactNode
  /** Makes the whole row a link: a router link without children. */
  link?: ReactElement<{ className?: string; children?: ReactNode }>
  onClick?: () => void
  /** For a setting that differs from the default: a dot, and the way back. */
  changed?: { label: string; onReset: () => void } | undefined
  /** Takes both columns of a directory. */
  wide?: boolean
}

/** One line in a card. If the row opens something, it holds no other control. */
export function Row(props: RowProps) {
  const { title, description, icon, tile, value, end, link, onClick, wide, changed } = props
  const opens = Boolean(link ?? onClick)
  const className = cx(styles.row, opens && styles.opens, wide && styles.wide)
  const content = (
    <>
      {(tile ?? icon) && (
        <span className={styles.lead}>{tile ?? (icon && <Icon name={icon} size={16} />)}</span>
      )}
      <span className={styles.words}>
        <span className={styles.title}>
          {title}
          {changed && <span className={styles.changed} aria-hidden="true" />}
        </span>
        {description && <span className={styles.description}>{description}</span>}
      </span>
      {[value, end, changed, opens].some(Boolean) && (
        <span className={styles.end}>
          {changed && (
            <IconButton icon="undo" size="small" label={changed.label} onClick={changed.onReset} />
          )}
          {value && <span className={styles.value}>{value}</span>}
          {end}
          {opens && (
            <span className={styles.chevron}>
              <Icon name="chevron-right" size={16} />
            </span>
          )}
        </span>
      )}
    </>
  )
  if (link) return cloneElement(link, { className, children: content })
  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick}>
        {content}
      </button>
    )
  }
  return <div className={className}>{content}</div>
}

/** Rows in two columns inside one card. */
export function DirectoryCard({ children }: { children: ReactNode }) {
  return <Card className={styles.directory}>{children}</Card>
}
