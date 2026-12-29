import type { App } from '@let-there-be/shared'
import { Link, useParams } from '@tanstack/react-router'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { AppStatus, shortAddress, useApps } from '../../app/apps'
import { useProblems } from '../../app/problems'
import { useViewer } from '../../app/session'
import { Stage } from '../../app/shell'
import { agoIn, minutesSince, useLocale } from '../../i18n/format'
import { Refused } from '../../server/api'
import { services } from '../../services/registry'
import { buttonClass, Card, Icon, Row } from '../../ui'
import { NotFoundPage } from '../errors/ErrorPages'
import { AppsPanel } from './AppsPanel'
import { EmbeddedApp } from './EmbeddedApp'

/** State with the reason, for whoever can do something about it. */
export function StateRow({ app: { state, problem, since } }: { app: App }) {
  const { t } = useTranslation()
  const { say } = useProblems()
  const locale = useLocale()
  const time = since ? t('apps.since', { time: agoIn(locale, minutesSince(since)) }) : undefined
  const why = problem ? say(new Refused({ code: problem })) : undefined
  const description = [why, time].filter(Boolean).join(' ')
  return (
    <Row
      title={t('apps.state')}
      {...(description && { description })}
      end={<AppStatus state={state} />}
    />
  )
}

/** An app we only know the address of: whether it runs, and the way to it. */
function LinkedApp({ app }: { app: App }) {
  const { t } = useTranslation()
  const { admin } = useViewer()
  const { id, name, category, address } = app
  return (
    <Stage
      title={name}
      description={t(`category.${category}`)}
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
            href={address}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass({ look: 'primary', icon: true })}
          >
            <Icon name="external-link" size={16} />
            {t('apps.open', { name })}
          </a>
        </>
      }
    >
      <Card>
        {admin ? (
          <StateRow app={app} />
        ) : (
          <Row
            title={t('apps.state')}
            {...(app.state === 'unreachable' && { description: t('home.adminsKnow') })}
            end={<AppStatus state={app.state} />}
          />
        )}
        <Row title={t('apps.address')} value={shortAddress(address)} />
      </Card>
    </Stage>
  )
}

export function AppPage() {
  const { app: id = '', _splat: path = '' } = useParams({ strict: false })
  const app = useApps().appOf(id)
  if (!app) return <NotFoundPage />
  const Service = services[app.connector]
  if (Service) {
    return (
      <Suspense>
        <Service key={id} app={app} path={path} />
      </Suspense>
    )
  }
  if (path) return <NotFoundPage />
  return (
    <>
      <AppsPanel app={app} />
      {/* A new address is a new page. */}
      {app.embed ? <EmbeddedApp key={`${id} ${app.address}`} app={app} /> : <LinkedApp app={app} />}
    </>
  )
}
