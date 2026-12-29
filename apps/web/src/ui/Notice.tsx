import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Card } from './Card'
import { cx } from './cx'
import styles from './Notice.module.css'

/** Title, one sentence, up to two buttons. One per page. */
export function Notice({
  title,
  text,
  actions,
}: {
  title: string
  text: string
  actions?: ReactNode
}) {
  return (
    <div className={styles.notice} role="status">
      <div className={styles.words}>
        <p className={styles.title}>{title}</p>
        <p className={styles.text}>{text}</p>
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  )
}

/** Says what belongs here and offers the first step. */
export function EmptyState({
  title,
  text,
  action,
}: {
  title: string
  text: string
  action?: ReactNode
}) {
  return (
    <Card className={styles.empty}>
      <h2 className={styles.title}>{title}</h2>
      <p className={styles.text}>{text}</p>
      {action && <div className={styles.first}>{action}</div>}
    </Card>
  )
}

/** Still bars in the shape of rows. They appear after 200 ms, so that quick answers do not flash. */
export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  const { t } = useTranslation()
  return (
    <Card className={styles.waiting} role="status" aria-label={t('ui.loading')}>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className={styles.lines}>
          <span className={cx(styles.bar)} style={{ width: `${String(24 + ((row * 7) % 16))}%` }} />
          <span
            className={cx(styles.bar)}
            style={{ width: `${String(44 + ((row * 11) % 20))}%` }}
          />
        </div>
      ))}
    </Card>
  )
}
