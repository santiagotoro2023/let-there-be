import { useNavigate } from '@tanstack/react-router'
import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Menu } from '../../ui'
import { useProblems } from '../problems'
import { signOut, useViewer } from '../session'

/** The last button of the rail: who is signed in, their account, and the way out. */
export function PersonMenu(props: ComponentProps<'button'>) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { attempt } = useProblems()
  const { me } = useViewer()
  const role = me.role.name ?? t(`roles.names.${me.role.base}`)
  return (
    <Menu
      side="right"
      align="end"
      trigger={<button type="button" {...props} />}
      groups={[
        {
          label: `${me.displayName}, ${role}`,
          entries: [
            {
              label: t('account.title'),
              icon: 'user',
              leads: true,
              onSelect: () => void navigate({ to: '/settings/$page', params: { page: 'account' } }),
            },
            {
              label: t('account.signOut'),
              icon: 'logout',
              onSelect: () => void attempt(t('account.notSignedOut'), signOut),
            },
          ],
        },
      ]}
    />
  )
}
