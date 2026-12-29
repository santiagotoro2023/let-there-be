import { useTranslation } from 'react-i18next'
import { Dialog, KeyHint } from '../../ui'
import { useSidebar } from '../sidebar/useSidebar'
import styles from './help.module.css'
import { closeShortcuts } from './open'

const groups = [
  {
    id: 'everywhere',
    lines: [
      ['search', ['Ctrl', 'K']],
      ['panel', ['Ctrl', 'B']],
      ['pageSearch', ['/']],
      ['shortcuts', ['?']],
      ['close', ['Esc']],
    ],
  },
  {
    id: 'pages',
    lines: [
      ['home', ['G', 'H']],
      ['settings', ['G', ',']],
    ],
  },
] as const

export function ShortcutsDialog({ open }: { open: boolean }) {
  const { t } = useTranslation()
  // Only groups that this person has, by the names they gave them.
  const sections = useSidebar().entries.flatMap((entry) =>
    entry.kind === 'group' && entry.key ? { id: entry.id, word: entry.word, key: entry.key } : [],
  )
  return (
    <Dialog open={open} onClose={closeShortcuts} title={t('help.shortcuts')}>
      {groups.map(({ id, lines }) => (
        <section key={id} className={styles.group}>
          <h3 className={styles.heading}>{t(`help.groups.${id}`)}</h3>
          <dl className={styles.lines}>
            {lines.map(([name, keys]) => (
              <div key={name} className={styles.line}>
                <dt>{t(`help.keys.${name}`)}</dt>
                <dd>
                  <KeyHint keys={keys} />
                </dd>
              </div>
            ))}
            {id === 'pages' &&
              sections.map(({ id: section, word, key }) => (
                <div key={section} className={styles.line}>
                  <dt>{word}</dt>
                  <dd>
                    <KeyHint keys={['G', key.toUpperCase()]} />
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      ))}
    </Dialog>
  )
}
