import { Dialog } from '@base-ui/react/dialog'
import { useTranslation } from 'react-i18next'
import { useKeys } from '../keys'
import { useShortcut } from '../shortcuts'
import { closeSearch, openSearch, useSearchOpen } from './open'
import { Results } from './Results'
import styles from './Search.module.css'

/** One search over everything the person may see (docs/SCREENS.md section 4). */
export function Search() {
  const { t } = useTranslation()
  const open = useSearchOpen()
  useShortcut(useKeys().keyFor('search'), open ? closeSearch : openSearch)
  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) closeSearch()
        }}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className={styles.scrim} />
          <Dialog.Popup className={styles.dialog}>
            <Dialog.Title className="visuallyHidden">{t('search.title')}</Dialog.Title>
            <Results />
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
