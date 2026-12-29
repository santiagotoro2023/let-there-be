import { Link, useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { loadSession } from '../../app/session'
import { Stage } from '../../app/shell'
import { copyText, Button, EmptyState, linkClass, toast } from '../../ui'
import { BareWindow } from '../setup/BareWindow'
import styles from '../setup/setup.module.css'

/** Also shown for what a person may not know about (docs/SCREENS.md section 10). */
export function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <Stage title={t('errors.notFound')}>
      <EmptyState
        title={t('errors.notFoundTitle')}
        text={t('errors.notFoundText')}
        action={
          <Link to="/" className={linkClass}>
            {t('errors.toHome')}
          </Link>
        }
      />
    </Stage>
  )
}

/** Nothing can be shown without the server. Looks again by itself every five seconds. */
export function NoServerPage() {
  const { t } = useTranslation()
  useEffect(() => {
    const timer = window.setInterval(() => void loadSession().catch(() => undefined), 5000)
    return () => {
      window.clearInterval(timer)
    }
  }, [])
  return (
    <BareWindow title={t('problems.noServer')}>
      <h1 className={styles.title}>{t('problems.noServer')}</h1>
      <p className={styles.why} role="status">
        {t('problems.noServerText')}
      </p>
    </BareWindow>
  )
}

/** One page failed. The rail and the status bar around it still work. */
export function CrashPage({ error }: { error: unknown }) {
  const { t } = useTranslation()
  const router = useRouter()
  const details = error instanceof Error ? (error.stack ?? error.message) : String(error)
  return (
    <Stage title={t('errors.crashed')}>
      <EmptyState
        title={t('errors.crashedTitle')}
        text={t('errors.crashedText')}
        action={
          <>
            <Button
              look="primary"
              onClick={() => {
                void router.invalidate()
              }}
            >
              {t('errors.reload')}
            </Button>
            <Button
              onClick={() => {
                copyText(details).then(
                  () => {
                    toast.done(t('errors.copied'))
                  },
                  () => {
                    toast.failed(t('errors.notCopied'), t('errors.notCopiedText'))
                  },
                )
              }}
            >
              {t('errors.copy')}
            </Button>
          </>
        }
      />
    </Stage>
  )
}
