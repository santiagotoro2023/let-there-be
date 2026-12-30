import type { ReactNode } from 'react'
import { brand } from '@let-there-be/shared'
import { cx } from '../../ui'
import styles from './Shell.module.css'
import { useNamedStage } from './stageName'

interface StageProps {
  title: string
  /** What the page is called, if its title says something else. */
  name?: string
  description?: string
  /** Buttons on the title's line. At most one of them is primary. */
  actions?: ReactNode
  /**
   * `settings` is narrower. `choices` is as narrow, for settings pages that change things themselves
   * instead of leading to others. `full` is for tables with many columns.
   */
  width?: 'page' | 'settings' | 'choices' | 'full'
  children?: ReactNode
}

/** Right part of the frame: the page with its title. */
export function Stage({ title, name, description, actions, width = 'page', children }: StageProps) {
  useNamedStage(name ?? title)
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

/** A stage under a 48px bar, for chats and embedded apps. The page brings its own scrolling. */
export function BarStage({
  title,
  bar,
  children,
}: {
  title: string
  bar: ReactNode
  children: ReactNode
}) {
  useNamedStage(title)
  return (
    <main id="stage" className={styles.barStage} tabIndex={-1}>
      <title>{`${title} - ${brand.name}`}</title>
      <div className={styles.bar}>{bar}</div>
      {children}
    </main>
  )
}
