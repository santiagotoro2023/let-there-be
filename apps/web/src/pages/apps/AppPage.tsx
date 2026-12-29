import { Link, Navigate, useParams } from '@tanstack/react-router'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { useViewer } from '../../sample/people'
import { services } from '../../services/registry'
import { useHouse } from '../../sample/house'
import { buttonClass, Card, Icon, Row, Section, Status } from '../../ui'
import { NotFoundPage } from '../errors/ErrorPages'

/** The page of an app that has no pages of its own yet. */
export function AppPage() {
  const { t } = useTranslation()
  const { app: id } = useParams({ from: '/app/a/$app' })
  const { apps, problems } = useHouse()
  const { admin } = useViewer()
  const app = apps.find((one) => one.id === id)
  if (!app) return <NotFoundPage />
  if (app.installing) return <Navigate to="/add/$id/progress" params={{ id }} replace />
  const Service = services[id]
  if (Service) {
    return (
      <Suspense>
        <Service />
      </Suspense>
    )
  }
  const silent = problems.some((problem) => problem.app === id && problem.kind === 'silent')
  return (
    <Stage
      title={app.name}
      description={app.address}
      actions={
        <>
          {admin && (
            <Link
              to="/a/$app/settings"
              params={{ app: id }}
              className={buttonClass({ icon: true })}
            >
              <Icon name="sliders" size={16} />
              {t('settings.title')}
            </Link>
          )}
          <a
            href={`https://${app.address}`}
            target="_blank"
            rel="noreferrer"
            className={buttonClass({ icon: true })}
          >
            <Icon name="external-link" size={16} />
            {t('apps.openIn', { name: app.name })}
          </a>
        </>
      }
    >
      <Section title={t('apps.overview')}>
        <Card>
          <Row
            title={t('apps.state')}
            end={
              <Status
                tone={silent ? 'bad' : 'ok'}
                word={silent ? t('state.silent') : t('state.running')}
              />
            }
          />
          <Row title={t('apps.version')} value={app.version || t('state.unknown')} />
        </Card>
      </Section>
    </Stage>
  )
}
