import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { useHouse } from '../../sample/house'
import { useViewer } from '../../app/session'
import { useRecentActivity } from '../../server/queries'
import { Button, buttonClass, EmptyState, Icon, Menu, toast, WidgetGrid } from '../../ui'
import { widgetIds, widgets, type WidgetId } from '../../widgets/registry'
import { loadLayout, saveLayout, standard, standardForOthers, type Placed } from './layout'

export function HomePage() {
  const { t } = useTranslation()
  const { apps, problems, scenario } = useHouse()
  const [saved, setSaved] = useState(loadLayout)
  /** What is being changed, until "Done". */
  const [draft, setDraft] = useState<readonly Placed[]>()
  const editing = draft !== undefined
  const { admin } = useViewer()
  const recent = useRecentActivity({ changes: 'true' }).data?.entries ?? []
  const start = admin ? standard : standardForOthers
  const layout = draft ?? saved ?? start

  const unfinished = admin && scenario === 'first'
  /** Server data and open points of the setup are for those who can do something about them. */
  const may = (id: WidgetId) => {
    if (id === 'unfinished') return unfinished
    return admin || (id !== 'load' && id !== 'actions' && id !== 'running')
  }
  const shown = layout.filter(({ id }) => {
    if (!may(id)) return false
    if (id === 'unfinished') return true
    // While editing, everything shows its place, also what has nothing to say right now.
    if (editing) return true
    if (id === 'attention') return problems.length > 0
    // Somebody who only watches films would look at an empty card for ever.
    if (id === 'recent' && !admin) return recent.length > 0
    return apps.length > 0
  })
  const missing = widgetIds.filter((id) => may(id) && !layout.some((placed) => placed.id === id))

  const save = (next: readonly Placed[] | undefined) => {
    setSaved(next)
    saveLayout(next)
  }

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
          const before = saved
          save(draft)
          setDraft(undefined)
          toast.done(t('home.saved'), {
            undo: () => {
              save(before)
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
        problems.length > 0
          ? t('home.attention', { count: problems.length })
          : apps.length > 0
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
              <>
                <Link to="/add" className={buttonClass({ look: 'primary', icon: true })}>
                  <Icon name="plus" size={16} />
                  {t('home.install')}
                </Link>
                <Link to="/add" className={buttonClass({ icon: true })}>
                  <Icon name="link" size={16} />
                  {t('home.connect')}
                </Link>
              </>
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
            ...(id === 'attention' && problems.length > 0 && { keep: t('home.keepAttention') }),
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
