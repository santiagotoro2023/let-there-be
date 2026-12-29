import { useTranslation } from 'react-i18next'
import type { CatalogueEntry } from '@let-there-be/shared'
import { cx, Icon } from '../../ui'
import styles from './apps.module.css'

const abilities = ['open', 'watch', 'read', 'act'] as const
/** How many of them each level has (docs/CATALOGUE.md). */
const able = { tile: 2, simple: 3, full: 4 }

/** What this app can do with another one, and what not yet. */
export function Abilities({ name, level }: { name: string; level: CatalogueEntry['level'] }) {
  const { t } = useTranslation()
  return (
    <ul className={styles.can}>
      {abilities.map((ability, index) => {
        const yes = index < able[level]
        return (
          <li key={ability}>
            <span className={cx(styles.sign, yes && styles.yes)}>
              <Icon name={yes ? 'check' : 'minus'} size={16} />
            </span>
            {t(yes ? `apps.ability.${ability}` : `apps.inability.${ability}`, { name })}
          </li>
        )
      })}
    </ul>
  )
}
