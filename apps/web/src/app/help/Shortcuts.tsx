import { useTranslation } from 'react-i18next'
import { Dialog, KeyHint } from '../../ui'
import { useHouse } from '../../sample/house'
import { categories, categoryIds } from '../categories'
import { useShortcut } from '../shortcuts'
import { createStore } from '../store'
import styles from './help.module.css'

const open = createStore(false)
export const openShortcuts = (): void => {
  open.set(true)
}

const groups = [
  {
    id: 'everywhere',
    lines: [
      ['search', ['Ctrl', 'K']],
      ['helper', ['Ctrl', 'J']],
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
  {
    id: 'lists',
    lines: [
      ['new', ['Alt', 'N']],
      ['next', ['J']],
      ['previous', ['K']],
      ['done', ['Ctrl', '↵']],
      ['undo', ['Ctrl', 'Z']],
    ],
  },
] as const

export function Shortcuts() {
  const { t } = useTranslation()
  const { apps } = useHouse()
  // Only groups that this person has.
  const sections = categoryIds.filter((id) => apps.some(({ category }) => category === id))
  useShortcut('?', openShortcuts)
  return (
    <Dialog
      open={open.use()}
      onClose={() => {
        open.set(false)
      }}
      title={t('help.shortcuts')}
    >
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
              sections.map((section) => (
                <div key={section} className={styles.line}>
                  <dt>{t(`category.${section}`)}</dt>
                  <dd>
                    <KeyHint keys={['G', categories[section].key.toUpperCase()]} />
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      ))}
    </Dialog>
  )
}
