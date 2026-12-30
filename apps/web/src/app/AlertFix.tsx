import type { Alert } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Button, buttonClass } from '../ui'
import { openTasks } from './tasks/open'

/** Leads to where the cause can be found. */
export function AlertFix({ alert: { app, kind } }: { alert: Alert }) {
  const { t } = useTranslation()
  const className = buttonClass({ size: 'small' })
  if (kind === 'backup_old' || kind === 'update_new') {
    const page = kind === 'backup_old' ? 'backup' : 'update'
    return (
      <Link to="/settings/$page" params={{ page }} className={className}>
        {t(`settings.pages.${page}`)}
      </Link>
    )
  }
  if (kind === 'task_failed') {
    return (
      <Button
        size="small"
        onClick={() => {
          openTasks()
        }}
      >
        {t('alerts.see')}
      </Button>
    )
  }
  if (app !== null && (kind === 'certificate_ends' || kind === 'certificate_failed')) {
    return (
      <Link to="/a/$app/$" params={{ app, _splat: 'certificates' }} className={className}>
        {t('alerts.see')}
      </Link>
    )
  }
  if (app === null) {
    return (
      <Link to="/activity" className={className}>
        {t('home.seeActivity')}
      </Link>
    )
  }
  return (
    <Link to="/a/$app/settings" params={{ app }} className={className}>
      {t(kind === 'certificate' ? 'alerts.compare' : 'alerts.see')}
    </Link>
  )
}
