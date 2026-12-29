import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Button, Dialog, KeyHint } from '../../ui'
import { shownKeys } from '../keys'
import styles from './help.module.css'
import { closeShortcuts } from './open'
import { useShortcutList } from './useShortcutList'

/** What works now, by the names and the keys this person has given. */
export function ShortcutsDialog({ open }: { open: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const lines = [
    ...useShortcutList(),
    { id: 'close', group: 'everywhere', name: t('help.keys.close'), key: 'esc' },
  ]
  return (
    <Dialog
      open={open}
      onClose={closeShortcuts}
      title={t('help.shortcuts')}
      actions={
        <Button
          icon="keyboard"
          onClick={() => {
            closeShortcuts()
            void navigate({ to: '/settings/$page', params: { page: 'shortcuts' } })
          }}
        >
          {t('shortcuts.change')}
        </Button>
      }
    >
      {(['everywhere', 'pages'] as const).map((part) => (
        <section key={part} className={styles.group}>
          <h3 className={styles.heading}>{t(`help.groups.${part}`)}</h3>
          <dl className={styles.lines}>
            {lines
              .filter(({ group, key }) => group === part && key)
              .map(({ id, name, key }) => (
                <div key={id} className={styles.line}>
                  <dt>{name}</dt>
                  <dd>
                    <KeyHint keys={shownKeys(key) ?? []} />
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      ))}
    </Dialog>
  )
}
