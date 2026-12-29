import { Link } from '@tanstack/react-router'
import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import type { Messages } from '../i18n/en'
import { Loaded } from '../app/Loaded'
import { RecentActivity } from '../app/RecentActivity'
import { useViewer } from '../app/session'
import { useRecentActivity } from '../server/queries'
import { AlertFix } from '../app/AlertFix'
import { useAlerts, useAlertWords } from '../app/alerts'
import { AppStatus, AppTile, useApps } from '../app/apps'
import { cx, Icon, Row, type WidgetSize } from '../ui'
import styles from './widgets.module.css'

/** One row per problem, with the action that fixes it. */
function Attention() {
  const { t } = useTranslation()
  const { loud } = useAlerts()
  const { titleOf, sinceOf } = useAlertWords()
  const { admin } = useViewer()
  if (loud.length === 0) return <p className={styles.quiet}>{t('home.nothingWrong')}</p>
  return loud.map((alert) => (
    <Row
      key={alert.id}
      title={titleOf(alert)}
      description={sinceOf(alert)}
      {...(admin ? { end: <AlertFix alert={alert} /> } : { value: t('home.adminsKnow') })}
    />
  ))
}

function Favourites() {
  const { apps } = useApps()
  return (
    <ul className={styles.tiles}>
      {apps.map((app) => (
        <li key={app.id}>
          <Link to="/a/$app" params={{ app: app.id }} className={styles.tile}>
            <AppTile app={app} />
            <span className={styles.name}>{app.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Running() {
  const { apps } = useApps()
  return (
    <ul className={cx(styles.list, styles.states)}>
      {apps.map(({ id, name, state }) => (
        <li key={id} className={styles.line}>
          <Link to="/a/$app" params={{ app: id }} className={styles.plain}>
            {name}
          </Link>
          <AppStatus state={state} />
        </li>
      ))}
    </ul>
  )
}

function Recent() {
  const recent = useRecentActivity({ changes: 'true' })
  return <Loaded from={recent}>{({ entries }) => <RecentActivity entries={entries} />}</Loaded>
}

function Actions() {
  const { t } = useTranslation()
  return (
    <ul className={styles.list}>
      {(['add', 'activity'] as const).map((action) => (
        <li key={action}>
          <Link to={action === 'add' ? '/add' : '/activity'} className={styles.action}>
            <Icon name={action === 'add' ? 'plus' : 'bulletlist'} size={16} />
            {t(`home.action.${action}`)}
          </Link>
        </li>
      ))}
    </ul>
  )
}

interface WidgetDefinition {
  title: keyof Messages['home']['widget']
  sizes: readonly WidgetSize[]
  component: ComponentType
}

/** The widgets of the app itself (docs/CUSTOMISING.md section 4). Apps add their own. */
export const widgets = {
  attention: {
    title: 'attention',
    sizes: [
      { w: 2, h: 2 },
      { w: 4, h: 2 },
    ],
    component: Attention,
  },
  favourites: {
    title: 'favourites',
    sizes: [
      { w: 2, h: 2 },
      { w: 4, h: 1 },
    ],
    component: Favourites,
  },
  running: {
    title: 'running',
    sizes: [
      { w: 2, h: 2 },
      { w: 2, h: 3 },
      { w: 4, h: 2 },
    ],
    component: Running,
  },
  recent: {
    title: 'recent',
    sizes: [
      { w: 2, h: 2 },
      { w: 3, h: 2 },
      { w: 4, h: 2 },
    ],
    component: Recent,
  },
  actions: {
    title: 'actions',
    sizes: [
      { w: 1, h: 1 },
      { w: 1, h: 2 },
    ],
    component: Actions,
  },
} as const satisfies Record<string, WidgetDefinition>

export type WidgetId = keyof typeof widgets
export const widgetIds = Object.keys(widgets) as WidgetId[]
