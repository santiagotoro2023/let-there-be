import type { App } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AppStatus, AppTile } from '../../app/apps'
import { useViewer } from '../../app/session'
import { BarStage } from '../../app/shell'
import { Button, buttonClass, EmptyState, Icon, IconButton } from '../../ui'
import styles from './apps.module.css'

const key = 'let-there-be.framed'
const settled = 10_000

/**
 * Which addresses a page may put into a frame came with the page itself (docs/SECURITY.md section
 * 9). If this app was added since, a fresh page knows it. If a fresh one does not either, it stays
 * forbidden.
 */
function useForbidden(address: string): boolean {
  const [forbidden, setForbidden] = useState(false)
  useEffect(() => {
    const look = ({ effectiveDirective }: SecurityPolicyViolationEvent) => {
      if (effectiveDirective !== 'frame-src') return
      if (performance.now() < settled && sessionStorage.getItem(key) === address) {
        setForbidden(true)
        return
      }
      sessionStorage.setItem(key, address)
      window.location.reload()
    }
    document.addEventListener('securitypolicyviolation', look)
    return () => {
      document.removeEventListener('securitypolicyviolation', look)
    }
  }, [address])
  return forbidden
}

/** The app's own page inside ours (docs/SCREENS.md section 6). */
export function EmbeddedApp({ app }: { app: App }) {
  const { t } = useTranslation()
  const { admin } = useViewer()
  const { id, name, address, state } = app
  const forbidden = useForbidden(address)
  /** Once it is open it stays open: somebody may have typed something into it. */
  const [open, setOpen] = useState(state !== 'unreachable')
  const [turn, setTurn] = useState(0)
  if (!open && state === 'online') setOpen(true)

  const link = (
    <a
      href={address}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonClass({ size: 'small', icon: true })}
    >
      <Icon name="external-link" size={16} />
      {t('apps.newTab')}
    </a>
  )
  return (
    <BarStage
      title={name}
      bar={
        <>
          <AppTile app={app} size="small" />
          <h1 className={styles.barTitle}>{name}</h1>
          {state === 'unreachable' && <AppStatus state={state} />}
          <span className={styles.barEnd}>
            <IconButton
              icon="reload"
              look="quiet"
              label={t('apps.reload', { name })}
              onClick={() => {
                setOpen(true)
                setTurn(turn + 1)
              }}
            />
            {admin && (
              <Link
                to="/a/$app/settings"
                params={{ app: id }}
                className={buttonClass({ size: 'small', icon: true })}
              >
                <Icon name="sliders" size={16} />
                {t('settings.title')}
              </Link>
            )}
            {link}
          </span>
        </>
      }
    >
      {forbidden ? (
        <EmptyState title={t('apps.notInside', { name })} text={t('apps.notInsideText')} />
      ) : open ? (
        <iframe
          key={turn}
          className={styles.frame}
          title={name}
          src={address}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
          allow="fullscreen"
        />
      ) : (
        <EmptyState
          title={t('alerts.kinds.silent', { name })}
          text={t(admin ? 'apps.silentText' : 'home.adminsKnow')}
          action={
            <Button
              onClick={() => {
                setOpen(true)
              }}
            >
              {t('apps.tryAnyway')}
            </Button>
          }
        />
      )}
    </BarStage>
  )
}
