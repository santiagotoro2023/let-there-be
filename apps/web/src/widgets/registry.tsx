import { Link } from '@tanstack/react-router'
import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import type { Messages } from '../i18n/messages'
import { Loaded } from '../app/Loaded'
import { RecentActivity } from '../app/RecentActivity'
import { useViewer } from '../app/session'
import { useRecentActivity } from '../server/queries'
import { AlertFix } from '../app/AlertFix'
import { useAlerts, useAlertWords } from '../app/alerts'
import { AppStatus, AppTile, useApps } from '../app/apps'
import { pinId } from '../app/sidebar/arrange'
import { cx, Icon, Row, type WidgetSize } from '../ui'
import { linksIn, standardActions, useActions, type WidgetProps } from './contents'
import { headlines } from '../services/registry'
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

function Favourites({ settings }: WidgetProps) {
  const { apps: all } = useApps()
  const chosen = settings?.apps
  const apps = Array.isArray(chosen)
    ? chosen.flatMap((id) => all.find((app) => pinId(app.id) === id) ?? [])
    : all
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
      {apps.map((app) => {
        const Headline = app.state === 'online' && headlines[app.connector]
        return (
          <li key={app.id} className={styles.line}>
            <Link to="/a/$app" params={{ app: app.id }} className={styles.plain}>
              {app.name}
            </Link>
            <AppStatus state={app.state} />
            {Headline && (
              <span className={styles.headline}>
                <Headline app={app} />
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Recent() {
  const recent = useRecentActivity({ changes: 'true' })
  return <Loaded from={recent}>{({ entries }) => <RecentActivity entries={entries} />}</Loaded>
}

/** What is in the search can be put here as well: pages, apps and actions. */
function Actions({ settings }: WidgetProps) {
  const chosen = Array.isArray(settings?.entries) ? settings.entries : standardActions
  const known = useActions()
  const shown = chosen.flatMap((id) => known.find((one) => one.id === id) ?? [])
  return (
    <ul className={styles.list}>
      {shown.map(({ id, title, icon, to, run }) => (
        <li key={id}>
          {to ? (
            <Link to={to} className={styles.action}>
              <Icon name={icon} size={16} />
              {title}
            </Link>
          ) : (
            <button type="button" className={styles.action} onClick={run}>
              <Icon name={icon} size={16} />
              {title}
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

/** What a browser may open. The server checks it too, this is for what came another way. */
const isWebAddress = (url: string): boolean => /^https?:\/\//i.test(url)

function Bookmarks({ settings }: WidgetProps) {
  const { t } = useTranslation()
  const links = linksIn(settings).filter(({ url }) => isWebAddress(url))
  if (links.length === 0) return <p className={styles.quiet}>{t('home.noBookmarks')}</p>
  return (
    <ul className={styles.tiles}>
      {links.map(({ name, url }, index) => (
        <li key={index}>
          <a href={url} target="_blank" rel="noopener noreferrer" className={styles.tile}>
            <Icon name="external-link" size={16} />
            <span className={styles.name}>{name}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}

function Note({ settings }: WidgetProps) {
  const { t } = useTranslation()
  const text = typeof settings?.text === 'string' ? settings.text : ''
  return text ? (
    <p className={styles.note}>{text}</p>
  ) : (
    <p className={styles.quiet}>{t('home.emptyNote')}</p>
  )
}

interface WidgetDefinition {
  title: keyof Messages['home']['widget']
  sizes: readonly WidgetSize[]
  component: ComponentType<WidgetProps>
  /** Has something to choose. */
  settings?: true
  /** There can be more than one, and each may have a title of its own. */
  several?: true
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
    settings: true,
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
      { w: 2, h: 2 },
    ],
    component: Actions,
    settings: true,
  },
  bookmarks: {
    title: 'bookmarks',
    sizes: [
      { w: 2, h: 1 },
      { w: 2, h: 2 },
      { w: 4, h: 1 },
    ],
    component: Bookmarks,
    settings: true,
    several: true,
  },
  note: {
    title: 'note',
    sizes: [
      { w: 2, h: 1 },
      { w: 2, h: 2 },
      { w: 4, h: 1 },
    ],
    component: Note,
    settings: true,
    several: true,
  },
} as const satisfies Record<string, WidgetDefinition>

export type WidgetId = keyof typeof widgets
export const widgetIds = Object.keys(widgets) as WidgetId[]
