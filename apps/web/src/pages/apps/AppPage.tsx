import { Link, Navigate, useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { films } from '../../sample/films'
import { logOf } from '../../sample/logs'
import { useViewer } from '../../sample/people'
import { services } from '../../services/registry'
import { useHouse } from '../../sample/house'
import {
  buttonClass,
  Card,
  EmptyState,
  Icon,
  LogView,
  Row,
  Section,
  Status,
  TabPanel,
  Tabs,
} from '../../ui'
import { NotFoundPage } from '../errors/ErrorPages'
import { useDevicesHelp } from './OnYourDevices'

/**
 * The page of an app that has no pages of its own yet. State, version and log are for admins: the
 * others want what is in it.
 */
export function AppPage() {
  const { t } = useTranslation()
  const { app: id } = useParams({ from: '/app/a/$app' })
  const { apps, problems, scenario } = useHouse()
  const { admin } = useViewer()
  const app = apps.find((one) => one.id === id)
  const { view } = useSearch({ from: '/app/a/$app' })
  const navigate = useNavigate()
  const devices = useDevicesHelp(id, app?.address ?? '')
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
  const content = (
    <>
      {admin && (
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
      )}
      {id === 'jellyfin' && (
        <Section title={t('films.title')}>
          {scenario === 'first' ? (
            <EmptyState
              title={t('films.none')}
              text={t(admin ? 'films.noneText' : 'films.noneOthers')}
            />
          ) : (
            <Card>
              {films.map(({ title, year, minutes }) => (
                <Row
                  key={title}
                  title={title}
                  description={String(year)}
                  value={t('films.minutes', { count: minutes })}
                />
              ))}
            </Card>
          )}
        </Section>
      )}
      {devices && (
        <Section title={devices.title}>
          <Card>{devices.row}</Card>
        </Section>
      )}
    </>
  )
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
      {admin ? (
        <Tabs
          label={app.name}
          value={view === 'log' ? 'log' : 'overview'}
          onChange={(next) =>
            void navigate({
              to: '/a/$app',
              params: { app: id },
              search: next === 'log' ? { view: next } : {},
              replace: true,
            })
          }
          tabs={[
            { value: 'overview', label: t('apps.overview') },
            { value: 'log', label: t('progress.log') },
          ]}
        >
          <TabPanel value="overview">{content}</TabPanel>
          <TabPanel value="log">
            <LogView label={t('progress.log')} lines={logOf(app)} height={480} />
          </TabPanel>
        </Tabs>
      ) : (
        content
      )}
    </Stage>
  )
}
