import { Link, useRouter } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { Button, EmptyState, linkClass, toast } from '../../ui'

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
                navigator.clipboard.writeText(details).then(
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
