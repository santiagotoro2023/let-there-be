import { Link } from '@tanstack/react-router'
import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { logoOf } from '../art/appLogos'
import type { Messages } from '../i18n/en'
import { agoIn, useLocale } from '../i18n/format'
import { useViewer } from '../sample/people'
import { load, loadTimes, useHouse } from '../sample/house'
import { changeSetup, laterSteps, useSetup } from '../sample/setup'
import {
  buttonClass,
  Chart,
  cx,
  Icon,
  linkClass,
  IconButton,
  LogoTile,
  Row,
  Status,
  toast,
  type WidgetSize,
} from '../ui'
import styles from './widgets.module.css'

/** One row per problem, with the action that fixes it. */
function Attention() {
  const { t } = useTranslation()
  const locale = useLocale()
  const { problems, appOf } = useHouse()
  const { admin } = useViewer()
  if (problems.length === 0) return <p className={styles.quiet}>{t('home.nothingWrong')}</p>
  return problems.map(({ id, app, kind, minutesAgo }) => {
    const name = appOf(app)?.name ?? app
    return (
      <Row
        key={id}
        title={t(`home.problem.${kind}`, { name })}
        description={t(`home.problem.${kind}Since`, { time: agoIn(locale, minutesAgo) })}
        {...(admin
          ? {
              end: (
                <Link to="/a/$app" params={{ app }} className={buttonClass({ size: 'small' })}>
                  {t(`home.problem.${kind}Fix`)}
                </Link>
              ),
            }
          : { value: t('home.adminsKnow') })}
      />
    )
  })
}

function Favourites() {
  const { apps } = useHouse()
  return (
    <ul className={styles.tiles}>
      {apps.map(({ id, name }) => (
        <li key={id}>
          <Link to="/a/$app" params={{ app: id }} className={styles.tile}>
            <LogoTile name={name} logo={logoOf(id)} />
            <span className={styles.name}>{name}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Load() {
  const { t } = useTranslation()
  const locale = useLocale()
  const percent = new Intl.NumberFormat(locale, { style: 'percent' })
  return (
    <Chart
      label={t('home.widget.load')}
      times={loadTimes}
      series={[
        { label: t('home.processor'), values: load.processor },
        { label: t('home.memory'), values: load.memory },
      ]}
      format={(value) => percent.format(value / 100)}
      max={100}
      height={148}
    />
  )
}

function Running() {
  const { t } = useTranslation()
  const { apps, problems } = useHouse()
  return (
    <ul className={cx(styles.list, styles.states)}>
      {apps.map(({ id, name }) => {
        const silent = problems.some(({ app, kind }) => app === id && kind === 'silent')
        return (
          <li key={id} className={styles.line}>
            <Link to="/a/$app" params={{ app: id }} className={styles.plain}>
              {name}
            </Link>
            <Status
              tone={silent ? 'bad' : 'ok'}
              word={silent ? t('state.silent') : t('state.running')}
            />
          </li>
        )
      })}
    </ul>
  )
}

function Recent() {
  const { t } = useTranslation()
  const locale = useLocale()
  const { events } = useHouse()
  if (events.length === 0) return <p className={styles.quiet}>{t('home.nothingYet')}</p>
  return (
    <ul className={styles.list}>
      {events.map(({ id, person, kind, thing, minutesAgo }) => (
        <li key={id} className={styles.line}>
          <span className={styles.event}>
            {t(`home.event.${kind}`, { person: person || t('home.byItself'), thing })}
          </span>
          <span className={styles.when}>{agoIn(locale, minutesAgo)}</span>
        </li>
      ))}
    </ul>
  )
}

/** What was skipped in the wizard (docs/FIRST-RUN.md). */
function Unfinished() {
  const { t } = useTranslation()
  const { finished, hidden } = useSetup()
  const open = laterSteps.filter((step) => !finished.includes(step) && !hidden.includes(step))
  if (open.length === 0) return <p className={styles.quiet}>{t('home.unfinished.none')}</p>
  return (
    <ul className={styles.list}>
      {open.map((step) => (
        <li key={step} className={styles.line}>
          <span className={styles.event}>{t(`home.unfinished.${step}`)}</span>
          <Link to="/setup/$step" params={{ step }} className={linkClass}>
            {t('home.unfinished.open')}
          </Link>
          <IconButton
            icon="close"
            size="small"
            label={t('home.unfinished.hide', { name: t(`home.unfinished.${step}`) })}
            onClick={() => {
              changeSetup({ hidden: [...hidden, step] })
              toast.done(t('home.unfinished.hidden'), {
                undo: () => {
                  changeSetup({ hidden })
                },
              })
            }}
          />
        </li>
      ))}
    </ul>
  )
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
  unfinished: {
    title: 'unfinished',
    sizes: [
      { w: 2, h: 2 },
      { w: 4, h: 1 },
    ],
    component: Unfinished,
  },
  favourites: {
    title: 'favourites',
    sizes: [
      { w: 2, h: 2 },
      { w: 4, h: 1 },
    ],
    component: Favourites,
  },
  load: {
    title: 'load',
    sizes: [
      { w: 2, h: 2 },
      { w: 4, h: 2 },
    ],
    component: Load,
  },
  running: {
    title: 'running',
    sizes: [
      { w: 1, h: 2 },
      { w: 2, h: 2 },
      { w: 1, h: 3 },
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
