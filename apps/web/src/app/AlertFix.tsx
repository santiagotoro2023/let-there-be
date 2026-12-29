import type { Alert } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { buttonClass } from '../ui'

/** Leads to where the cause can be found. */
export function AlertFix({ alert: { app, kind } }: { alert: Alert }) {
  const { t } = useTranslation()
  const className = buttonClass({ size: 'small' })
  if (app === null) {
    return (
      <Link to="/activity" className={className}>
        {t('home.action.activity')}
      </Link>
    )
  }
  return (
    <Link to="/a/$app/settings" params={{ app }} className={className}>
      {t(kind === 'certificate' ? 'alerts.compare' : 'alerts.see')}
    </Link>
  )
}
