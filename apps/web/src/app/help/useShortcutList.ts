import { useTranslation } from 'react-i18next'
import { actionKeys, actions, goTo, useKeys } from '../keys'
import { useViewer } from '../session'
import { useSidebar } from '../sidebar/useSidebar'

export interface ShortcutLine {
  id: string
  group: 'everywhere' | 'pages'
  name: string
  /** Ours, until somebody chooses others. */
  standard: string | undefined
  /** What works now. */
  key: string | undefined
}

/** Everything that can have a shortcut: actions, and what stands in this person's sidebar. */
export function useShortcutList(): ShortcutLine[] {
  const { t } = useTranslation()
  const { keyOf } = useKeys()
  const { helper } = useViewer().me
  const places = useSidebar().entries.map((entry) => {
    if (entry.kind === 'pin') return { id: entry.id, name: entry.app.name, letter: undefined }
    if (entry.kind === 'page') return { id: entry.id, name: entry.page.title, letter: undefined }
    return { id: entry.id, name: entry.label, letter: entry.key }
  })
  return [
    // Without a model there is no trace of the helper.
    ...actions
      .filter((id) => id !== 'helper' || helper)
      .map((id) => ({
        id,
        group: id === 'home' || id === 'settings' ? ('pages' as const) : ('everywhere' as const),
        name: t(`help.keys.${id}`),
        standard: actionKeys[id],
      })),
    ...places.map(({ id, name, letter }) => ({
      id: goTo(id),
      group: 'pages' as const,
      name,
      standard: letter && `g ${letter}`,
    })),
  ].map((line) => ({ ...line, key: keyOf(line.id, line.standard) }))
}
