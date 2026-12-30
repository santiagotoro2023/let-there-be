import type { App, WebPreview, WebWish } from '@let-there-be/shared'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { ConfirmDialog, Diff, Notice, SkeletonRows, Status } from '../../ui'
import { actConfirmed, ask } from '../service'
import styles from './nginx.module.css'

/**
 * Every change of NGINX passes here: what it does to which file, and what NGINX says to it. Nothing has
 * been changed until somebody applies it.
 */
export function Review({
  app,
  wish,
  onClose,
  onDone,
}: {
  app: App
  wish: WebWish
  onClose: () => void
  onDone?: () => void
}) {
  const { t } = useTranslation()
  const { attempt, say } = useProblems()
  const [found, setFound] = useState<WebPreview>()
  const [problem, setProblem] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let isOver = false
    ask<WebPreview>(app, 'preview', wish).then(
      (preview) => {
        if (!isOver) setFound(preview)
      },
      (error: unknown) => {
        if (!isOver) setProblem(error)
      },
    )
    return () => {
      isOver = true
    }
  }, [app, wish])
  const apply = async () => {
    if (!found) return
    setBusy(true)
    const files = found.files.map(({ path, digest, text, link }) => ({ path, digest, text, link }))
    const deed = { action: 'config.change', object: files.at(-1)?.path ?? '' }
    const worked = await attempt(t('web.review.failed'), () => actConfirmed(app, deed, { files }))
    setBusy(false)
    onClose()
    if (worked) onDone?.()
  }
  const complaints = found?.sayings.filter(({ level }) => !found.works || level !== 'notice') ?? []
  return (
    <ConfirmDialog
      open
      wide
      onClose={onClose}
      title={t('web.review.title')}
      description={t('web.review.text')}
      confirm={t('web.review.apply')}
      busy={busy}
      blocked={!found?.works}
      onConfirm={() => void apply()}
    >
      <div className={styles.review}>
        {problem !== undefined && <Notice title={t('web.review.refused')} text={say(problem)} />}
        {!found && problem === undefined && <SkeletonRows rows={4} />}
        {found && (
          <>
            <div>
              <Status
                tone={found.works ? 'ok' : 'bad'}
                word={t(found.works ? 'web.review.works' : 'web.review.broken')}
              />
              {complaints.length === 0 ? (
                <p className={styles.explain}>{t('web.review.worksText')}</p>
              ) : (
                complaints.map(({ text, file, line }) => (
                  <p key={`${file}:${String(line)}:${text}`} className={styles.explain}>
                    {file ? t('web.review.at', { text, file, line }) : text}
                  </p>
                ))
              )}
            </div>
            {found.files.map(({ path, before, text, link }) => (
              <section key={path} className={styles.changed}>
                <h3 className={styles.path}>{path}</h3>
                {link !== '' ? (
                  <p className={styles.explain}>{t('web.review.link', { link })}</p>
                ) : text === null && before === null ? (
                  <p className={styles.explain}>{t('web.review.gone')}</p>
                ) : (
                  <Diff label={path} before={before ?? ''} after={text ?? ''} />
                )}
              </section>
            ))}
          </>
        )}
      </div>
    </ConfirmDialog>
  )
}
