import type { ReactNode } from 'react'
import { brand } from '@let-there-be/shared'
import { cx } from '../../ui'
import styles from './Shell.module.css'

interface StageProps {
  title: string
  description?: string
  /** Buttons on the title's line. At most one of them is primary. */
  actions?: ReactNode
  /** `settings` is narrower, `full` is for tables with many columns. */
  width?: 'page' | 'settings' | 'full'
  children?: ReactNode
}

/** Right part of the frame: the page with its title. */
export function Stage({ title, description, actions, width = 'page', children }: StageProps) {
  return (
    <main id="stage" className={styles.stage} tabIndex={-1}>
      <title>{`${title} - ${brand.name}`}</title>
      <div className={cx(styles.column, width !== 'page' && styles[width])}>
        <header className={styles.header}>
          <div className={styles.headline}>
            <h1 className={styles.title}>{title}</h1>
            {actions && <div className={styles.actions}>{actions}</div>}
          </div>
          {description && <p className={styles.description}>{description}</p>}
        </header>
        <div className={styles.sections}>{children}</div>
      </div>
    </main>
  )
}
