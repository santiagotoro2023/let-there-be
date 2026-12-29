import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { useAlerts } from '../../app/alerts'
import { useApps } from '../../app/apps'
import { setPreferences, usePreferences, usePreferenceState } from '../../app/preferences'
import { useViewer } from '../../app/session'
import { useRecentActivity } from '../../server/queries'
import { Button, buttonClass, EmptyState, Icon, Menu, toast, WidgetGrid } from '../../ui'
import { widgetIds, widgets, type WidgetId } from '../../widgets/registry'
import { readLayout, standard, standardForOthers, withUnknown, type Placed } from './layout'

export function HomePage() {
  const { t } = useTranslation()
  const { apps } = useApps()
  const { loud, open } = useAlerts()
  const { widgets: stored } = usePreferences()
  const { base, isLocked } = usePreferenceState()
  /** What is being changed, until "Done". */
  const [draft, setDraft] = useState<readonly Placed[]>()
  const editing = draft !== undefined
  const { admin } = useViewer()
  const recent = useRecentActivity({ changes: 'true' }).data?.entries ?? []
  const start = readLayout(base.widgets) ?? (admin ? standard : standardForOthers)
  const layout = draft ?? readLayout(stored) ?? start

  /** What runs and what can be added is for those who can do something about it. */
  const may = (id: WidgetId) => admin || (id !== 'actions' && id !== 'running')
  const shown = layout.filter(({ id }) => {
    if (!may(id)) return false
    // While editing, everything shows its place, also what has nothing to say right now.
    if (editing) return true
    if (id === 'attention') return loud.length > 0
    // Somebody who only watches films would look at an empty card for ever.
    if (id === 'recent' && !admin) return recent.length > 0
    return apps.length > 0
  })
  const missing = widgetIds.filter((id) => may(id) && !layout.some((placed) => placed.id === id))

  const actions = draft ? (
    <>
      <Menu
        trigger={
          <Button icon="plus" disabled={missing.length === 0}>
            {t('home.addWidget')}
          </Button>
        }
        groups={[
          {
            entries: missing.map((id) => ({
              label: t(`home.widget.${widgets[id].title}`),
              onSelect: () => {
                setDraft([...draft, { id, size: widgets[id].sizes[0] }])
              },
            })),
          },
        ]}
      />
      <Button
        onClick={() => {
          setDraft(start)
        }}
      >
        {t('home.standard')}
      </Button>
      <Button
        onClick={() => {
          setDraft(undefined)
        }}
      >
        {t('ui.cancel')}
      </Button>
      <Button
        look="primary"
        onClick={() => {
          const before = stored
          const next = withUnknown(draft, stored)
          // Arranged as at the start is not a choice: a new default still gets through.
          const same = JSON.stringify(next) === JSON.stringify(start)
          setPreferences({ widgets: same ? null : next })
          setDraft(undefined)
          toast.done(t('home.saved'), {
            undo: () => {
              setPreferences({ widgets: before })
            },
          })
        }}
      >
        {t('home.done')}
      </Button>
    </>
  ) : (
    <Button
      icon="sliders"
      data-tour="customise"
      disabled={isLocked('widgets')}
      onClick={() => {
        setDraft(layout)
      }}
    >
      {t('home.customise')}
    </Button>
  )

  return (
    <Stage
      title={
        loud.length > 0
          ? t('home.attention', { count: loud.length })
          : // Muted is quiet, but not well. And what is still being checked is not known.
            apps.length > 0 && open.length === 0 && apps.every(({ state }) => state === 'online')
            ? t('home.allWell')
            : t('home.title')
      }
      {...(editing && { description: t('home.editing') })}
      actions={actions}
    >
      {apps.length === 0 && !editing && (
        <EmptyState
          title={t('home.emptyTitle')}
          text={admin ? t('home.empty') : t('home.emptyGuest')}
          action={
            admin && (
              <Link to="/add" className={buttonClass({ look: 'primary', icon: true })}>
                <Icon name="plus" size={16} />
                {t('home.connect')}
              </Link>
            )
          }
        />
      )}
      <WidgetGrid
        label={t('home.widgets')}
        editing={editing}
        widgets={shown.map(({ id, size }) => {
          const { title, sizes, component: Content } = widgets[id]
          return {
            id,
            size,
            sizes,
            title: t(`home.widget.${title}`),
            ...(id === 'attention' && loud.length > 0 && { keep: t('home.keepAttention') }),
            content: <Content />,
          }
        })}
        onMove={(from, to) => {
          const moved = shown[from]
          const target = shown[to]
          if (!draft || !moved || !target) return
          // Places are counted among what is shown, and something may be hidden in between.
          const next = draft.filter((placed) => placed !== moved)
          next.splice(next.indexOf(target) + (to > from ? 1 : 0), 0, moved)
          setDraft(next)
        }}
        onResize={(id, size) => {
          setDraft(draft?.map((placed) => (placed.id === id ? { ...placed, size } : placed)))
        }}
        onRemove={(id) => {
          setDraft(draft?.filter((placed) => placed.id !== id))
        }}
      />
    </Stage>
  )
}
