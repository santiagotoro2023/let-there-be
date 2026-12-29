import { useId, type ComponentProps, type ReactNode } from 'react'
import styles from './Card.module.css'
import { cx } from './cx'

/** Never put a card into a card. */
export function Card({ className, ...rest }: ComponentProps<'div'>) {
  return <div {...rest} className={cx(styles.card, className)} />
}

export interface SectionProps {
  title: string
  description?: string
  count?: number
  /** One link or button at the right end of the title's line. */
  action?: ReactNode
  children: ReactNode
}

export function Section({ title, description, count, action, children }: SectionProps) {
  const id = useId()
  return (
    <section className={styles.section} aria-labelledby={id}>
      <div className={styles.head}>
        <h2 id={id} className={styles.title}>
          {title}
        </h2>
        {count !== undefined && <span className={styles.count}>{count}</span>}
        {action}
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {children}
    </section>
  )
}

/** Looks like a link and does something on this page. Real links use the router with `linkClass`. */
export function LinkButton({ className, ...rest }: ComponentProps<'button'>) {
  return <button type="button" {...rest} className={cx(styles.link, className)} />
}

export const linkClass = styles.link ?? ''
