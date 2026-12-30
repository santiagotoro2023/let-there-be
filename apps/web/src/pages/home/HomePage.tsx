import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAlerts } from '../../app/alerts'
import { useApps } from '../../app/apps'
import { laterOn } from '../../app/later'
import {
  setPreferences,
  usePreferences,
  usePreferenceState,
  type PlacedWidget,
} from '../../app/preferences'
import { useViewer } from '../../app/session'
import { Stage } from '../../app/shell'
import { useRecentActivity } from '../../server/queries'
import {
  Button,
  buttonClass,
  EmptyState,
  Icon,
  IconButton,
  Menu,
  Tabs,
  toast,
  WidgetGrid,
} from '../../ui'
import { widgetIds, widgets, type WidgetId } from '../../widgets/registry'
import { newId, readLayout, standard, standardForOthers, toStore, type Placed } from './layout'

const NameDialog = laterOn(() => import('../../app/NameDialog').then((all) => all.NameDialog))
const WidgetSheet = laterOn(() => import('./WidgetSheet').then((all) => all.WidgetSheet))
/** The first page has no ID in the address. */
const first = ''

export function HomePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { view = first } = useSearch({ strict: false })
  const { widgets: stored, homes } = usePreferences()
  const { base, isLocked } = usePreferenceState()
  const { admin } = useViewer()
  const extra = homes.find(({ id }) => id === view)
  const start = extra ? [] : (readLayout(base.widgets) ?? (admin ? standard : standardForOthers))
  const own = extra ? extra.widgets : stored
  const [asking, setAsking] = useState<'add' | 'rename'>()
  const [begins, setBegins] = useState<string>()
  const show = (id: string) => void navigate({ to: '/', search: id === first ? {} : { view: id } })

  const save = (next: readonly PlacedWidget[] | null) => {
    // Coming back to it must not begin with an empty page again.
    setBegins(undefined)
    if (!extra) setPreferences({ widgets: next })
    else {
      setPreferences({
        homes: homes.map((home) =>
          home.id === extra.id ? { ...home, widgets: [...(next ?? [])] } : home,
        ),
      })
    }
  }

  return (
    <>
      <OnePage
        // Another page starts afresh, without the changes of this one.
        key={extra?.id ?? first}
        layout={readLayout(own) ?? start}
        start={start}
        stored={own}
        name={extra?.name}
        begins={begins === extra?.id && begins !== undefined}
        locked={isLocked(extra ? 'homes' : 'widgets')}
        onSave={save}
        tabs={
          homes.length > 0
            ? {
                label: t('home.pages'),
                value: extra?.id ?? first,
                onChange: (id: string) => {
                  setBegins(undefined)
                  show(id)
                },
                tabs: [
                  { value: first, label: t('home.title') },
                  ...homes.map(({ id, name }) => ({ value: id, label: name })),
                ],
              }
            : undefined
        }
        pages={
          isLocked('homes')
            ? []
            : [
                {
                  label: t('home.addPage'),
                  icon: 'plus' as const,
                  disabled: homes.length >= 20,
                  onSelect: () => {
                    setAsking('add')
                  },
                },
                ...(extra
                  ? [
                      {
                        label: t('home.renamePage'),
                        icon: 'pencil' as const,
                        onSelect: () => {
                          setAsking('rename')
                        },
                      },
                      ...([-1, 1] as const).map((step) => {
                        const at = homes.indexOf(extra)
                        return {
                          label: t(step < 0 ? 'ui.earlier' : 'ui.later'),
                          icon: step < 0 ? ('arrow-left' as const) : ('arrow-right' as const),
                          disabled: at + step < 0 || at + step >= homes.length,
                          onSelect: () => {
                            const next = homes.filter((home) => home !== extra)
                            next.splice(at + step, 0, extra)
                            setPreferences({ homes: next })
                          },
                        }
                      }),
                      {
                        label: t('home.removePage'),
                        icon: 'trash' as const,
                        destructive: true,
                        onSelect: () => {
                          setPreferences({ homes: homes.filter((home) => home !== extra) })
                          show(first)
                          toast.done(t('home.pageRemoved', { name: extra.name }), {
                            undo: () => {
                              setPreferences({ homes })
                            },
                          })
                        },
                      },
                    ]
                  : []),
              ]
        }
      />
      {asking && (
        <Suspense>
          <NameDialog
            title={t(asking === 'add' ? 'home.addPage' : 'home.renamePage')}
            description={t('home.pageText')}
            confirm={t(asking === 'add' ? 'home.addPage' : 'home.savePage')}
            initial={asking === 'rename' ? (extra?.name ?? '') : ''}
            onClose={() => {
              setAsking(undefined)
            }}
            onName={(typed) => {
              const name = typed.trim()
              if (asking === 'rename') {
                setPreferences({
                  homes: homes.map((home) => (home.id === extra?.id ? { ...home, name } : home)),
                })
              } else {
                const id = newId('own-')
                setPreferences({ homes: [...homes, { id, name, widgets: [] }] })
                setBegins(id)
                show(id)
              }
              return Promise.resolve(true)
            }}
          />
        </Suspense>
      )}
    </>
  )
}

interface PageProps {
  layout: readonly Placed[]
  start: readonly Placed[]
  stored: readonly PlacedWidget[] | null
  /** Of a page that somebody has added. */
  name: string | undefined
  /** It is new, and the first thing to do is to fill it. */
  begins: boolean
  locked: boolean
  onSave: (widgets: readonly PlacedWidget[] | null) => void
  tabs: React.ComponentProps<typeof Tabs<string>> | undefined
  pages: React.ComponentProps<typeof Menu>['groups'][number]['entries']
}

const isRepeatable = (kind: WidgetId): boolean => 'several' in widgets[kind]

function OnePage(props: PageProps) {
  const { layout: saved, start, stored, name, begins, locked, onSave, tabs, pages } = props
  const { t } = useTranslation()
  const { apps } = useApps()
  const { loud, open: alerts } = useAlerts()
  /** What is being changed, until "Done". */
  const [draft, setDraft] = useState<readonly Placed[] | undefined>(begins ? [] : undefined)
  const editing = draft !== undefined
  const { admin } = useViewer()
  const recent = useRecentActivity({ changes: 'true' }).data?.entries ?? []
  const [open, setOpen] = useState<string>()
  const layout = draft ?? saved

  /** What runs and what can be added is for those who can do something about it. */
  const may = (kind: WidgetId) => admin || kind !== 'running'
  const shown = layout.filter(({ kind }) => {
    if (!may(kind)) return false
    // While editing, everything shows its place, also what has nothing to say right now.
    if (editing) return true
    if (kind === 'attention') return loud.length > 0
    // Somebody who only watches films would look at an empty card for ever.
    if (kind === 'recent' && !admin) return recent.length > 0
    return apps.length > 0 || kind === 'note' || kind === 'bookmarks'
  })
  const missing = widgetIds.filter(
    (kind) => may(kind) && (isRepeatable(kind) || !layout.some((placed) => placed.kind === kind)),
  )
  const titleOf = ({ kind, settings }: Placed): string =>
    (typeof settings?.title === 'string' && settings.title.trim()) ||
    t(`home.widget.${widgets[kind].title}`)
  const opened = layout.find(({ id }) => id === open)
  /** Saved at once if somebody only edits a note, otherwise with everything else. */
  const change = (next: readonly Placed[]) => {
    if (editing) setDraft(next)
    else onSave(toStore(next, stored))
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
            entries: missing.map((kind) => ({
              label: t(`home.widget.${widgets[kind].title}`),
              onSelect: () => {
                const id = isRepeatable(kind) ? newId(`${kind}:`) : kind
                setDraft([...draft, { id, kind, size: widgets[kind].sizes[0] }])
                // It has nothing to show before somebody has written something.
                if (isRepeatable(kind)) setOpen(id)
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
          const next = toStore(draft, stored)
          // Arranged as at the start is not a choice: a new default still gets through.
          const same = JSON.stringify(next) === JSON.stringify(toStore(start, null))
          onSave(same ? null : next)
          setDraft(undefined)
          toast.done(t('home.saved'), {
            undo: () => {
              onSave(before)
            },
          })
        }}
      >
        {t('home.done')}
      </Button>
    </>
  ) : (
    <>
      <Button
        icon="sliders"
        data-tour="customise"
        disabled={locked}
        onClick={() => {
          setDraft(layout)
        }}
      >
        {t('home.customise')}
      </Button>
      {pages.length > 0 && (
        <Menu
          trigger={<IconButton icon="more-horizontal" label={t('home.pageActions')} />}
          groups={[{ entries: pages }]}
        />
      )}
    </>
  )

  return (
    <Stage
      name={name ?? t('home.title')}
      title={
        name ??
        (loud.length > 0
          ? t('home.attention', { count: loud.length })
          : // Muted is quiet, but not well. And what is still being checked is not known.
            apps.length > 0 && alerts.length === 0 && apps.every(({ state }) => state === 'online')
            ? t('home.allWell')
            : t('home.title'))
      }
      {...(editing && { description: t('home.editing') })}
      actions={actions}
    >
      {tabs && !editing && <Tabs {...tabs} />}
      {(name !== undefined || apps.length > 0) && shown.length === 0 && !editing && (
        <EmptyState title={t('home.emptyPage')} text={t('home.emptyPageText')} />
      )}
      {apps.length === 0 && name === undefined && !editing && (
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
        widgets={shown.map((placed) => {
          const { id, kind, size, settings } = placed
          const { sizes, component: Content } = widgets[kind]
          const hasSettings = 'settings' in widgets[kind]
          return {
            id,
            size,
            sizes,
            title: titleOf(placed),
            written: isRepeatable(kind) && !locked,
            ...(hasSettings && {
              onSettings: () => {
                setOpen(id)
              },
            }),
            ...(kind === 'attention' && loud.length > 0 && { keep: t('home.keepAttention') }),
            content: <Content settings={settings} />,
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
      {opened && (
        <Suspense>
          <WidgetSheet
            key={opened.id}
            widget={opened}
            title={titleOf(opened)}
            onClose={() => {
              setOpen(undefined)
            }}
            onSave={(settings) => {
              change(layout.map((one) => (one === opened ? { ...one, settings } : one)))
              setOpen(undefined)
            }}
          />
        </Suspense>
      )}
    </Stage>
  )
}
