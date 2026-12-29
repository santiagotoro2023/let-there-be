import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { isBusy, useChange } from '../../sample/sites'
import { toast } from '../../ui'

/** Starts a change, or leads to the one that still waits for its answer. */
export function useOneChange(): (start: () => void) => void {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const change = useChange()
  return (start) => {
    if (change && isBusy(change)) {
      toast.failed(t('sites.busy', { name: change.id }), t('sites.busyText'))
      void navigate({ to: '/a/$app/change', params: { app: 'nginx' } })
    } else start()
  }
}
