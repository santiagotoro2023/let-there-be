import type { ActivityEntry } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { agoIn, minutesSince, useLocale } from '../i18n/format'
import { useActivityWords } from './activity'
import styles from './recent.module.css'

/** The last lines of the activity log, for a card. Each leads to its entry. */
export function RecentActivity({ entries }: { entries: readonly ActivityEntry[] }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { kindName, personName } = useActivityWords()
  if (entries.length === 0) return <p className={styles.quiet}>{t('home.nothingYet')}</p>
  return (
    <ul className={styles.list}>
      {entries.map((entry) => {
        const { id, kind, thing, problem, at } = entry
        const what = thing ? `${kindName(kind)}: ${thing}` : kindName(kind)
        return (
          <li key={id} className={styles.line}>
            <Link to="/activity" search={{ view: id }} className={styles.what}>
              {problem ? t('activity.didFail', { what }) : what}
            </Link>
            <span className={styles.when}>
              {`${personName(entry)}, ${agoIn(locale, minutesSince(at))}`}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
