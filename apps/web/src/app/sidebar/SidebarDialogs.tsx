import { useTranslation } from 'react-i18next'
import { ChoiceTiles, Dialog, Icon } from '../../ui'
import { AppTile, useApps } from '../apps'
import { NameDialog } from '../NameDialog'
import { UploadButton } from '../UploadButton'
import { changeApp, changeGroup } from './change'
import { groupIcons } from './groupIcons'
import type { Asked } from './asked'
import { useSidebar } from './useSidebar'

/** An app that has kept its logo. */
const logo = 'logo'

/** The two questions about an entry of the sidebar: its name, and its icon. */
export function SidebarDialogs({ asked, onClose }: { asked: Asked; onClose: () => void }) {
  const { t } = useTranslation()
  const { appOf } = useApps()
  const { groupById } = useSidebar()
  const { what, of, id } = asked
  const group = groupById(id)
  const app = of === 'app' ? appOf(id) : undefined
  const name = of === 'app' ? app?.name : group?.word
  if (name === undefined) return null
  if (what === 'icon') {
    const icon = (app ? app.icon : group?.icon) ?? (app ? logo : 'folder')
    const choose = (next: string | undefined) => {
      if (app) changeApp(id, { icon: next })
      else changeGroup(id, { icon: next })
      onClose()
    }
    return (
      <Dialog open onClose={onClose} title={t('sidebar.iconOf', { name })}>
        <ChoiceTiles
          icons
          label={t('sidebar.icon')}
          value={icon}
          onChange={(value) => {
            choose(value === logo ? undefined : value)
          }}
          options={[
            ...(app
              ? [
                  {
                    value: logo,
                    label: t('sidebar.ownLogo'),
                    preview: <AppTile app={{ ...app, icon: undefined }} size="icon" />,
                  },
                ]
              : []),
            ...groupIcons.map((value) => ({
              value,
              label: t(`sidebar.icons.${value}`),
              preview: <Icon name={value} />,
            })),
          ]}
        />
        {app && (
          <UploadButton
            kind="icon"
            onUploaded={(name) => {
              choose(name)
            }}
          />
        )}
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
