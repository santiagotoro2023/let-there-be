import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Menu } from '../../ui'
import { shownKeys, useKeys } from '../keys'
import { source } from '../source'
import { startTour } from '../tour/tour'
import { openShortcuts } from './open'

const visit = (path: string) => () => {
  window.open(source + path, '_blank', 'noreferrer')
}

/** The help button of the rail. The rail gives it its looks and its name. */
export function HelpMenu(props: ComponentProps<'button'>) {
  const { t } = useTranslation()
  const { keyFor } = useKeys()
  return (
    <Menu
      side="right"
      align="end"
      trigger={<button type="button" {...props} />}
      groups={[
        {
          entries: [
            { label: t('help.tour'), icon: 'play', leads: true, onSelect: startTour },
            {
              label: t('help.shortcuts'),
              icon: 'keyboard',
              keys: shownKeys(keyFor('shortcuts')),
              leads: true,
              onSelect: openShortcuts,
            },
          ],
        },
        {
          entries: [
            { label: t('help.documentation'), icon: 'book-open', onSelect: visit('#readme') },
            { label: t('help.report'), icon: 'warning-diamond', onSelect: visit('/issues/new') },
          ],
        },
      ]}
    />
  )
}
