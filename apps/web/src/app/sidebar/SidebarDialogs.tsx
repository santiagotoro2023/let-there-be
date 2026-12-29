import { useTranslation } from 'react-i18next'
import { ChoiceTiles, Dialog, Icon, type IconName } from '../../ui'
import { useApps } from '../apps'
import { NameDialog } from '../NameDialog'
import { changeApp, changeGroup } from './change'
import { groupIcons } from './groupIcons'
import type { Asked } from './asked'
import { useSidebar } from './useSidebar'

/** The two questions about an entry of the sidebar: its name, and its icon. */
export function SidebarDialogs({ asked, onClose }: { asked: Asked; onClose: () => void }) {
  const { t } = useTranslation()
  const { appOf } = useApps()
  const { groupById } = useSidebar()
  const { what, of, id } = asked
  const group = groupById(id)
  const name = of === 'app' ? appOf(id)?.name : group?.word
  if (name === undefined) return null
  if (what === 'icon') {
    return (
      <Dialog open onClose={onClose} title={t('sidebar.iconOf', { name })}>
        <ChoiceTiles<IconName>
          label={t('sidebar.icon')}
          value={group?.icon ?? 'folder'}
          onChange={(icon) => {
            changeGroup(id, { icon })
            onClose()
          }}
          options={groupIcons.map((value) => ({
            value,
            label: t(`sidebar.icons.${value}`),
            preview: <Icon name={value} />,
          }))}
        />
      </Dialog>
    )
  }
  return (
    <NameDialog
      title={t('sidebar.rename', { name })}
      description={t('sidebar.renameText')}
      confirm={t('sidebar.save')}
      initial={name}
      onClose={onClose}
      onName={(next) => {
        const change = { name: next.trim() }
        if (of === 'app') changeApp(id, change)
        else changeGroup(id, change)
        return Promise.resolve(true)
      }}
    />
  )
}
