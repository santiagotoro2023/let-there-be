import { Suspense, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AppTile, useApps } from '../../app/apps'
import { laterOn } from '../../app/later'
import { NameDialog } from '../../app/NameDialog'
import { setPreferences, usePreferences, usePreferenceState } from '../../app/preferences'
import { Stage } from '../../app/shell'
import { usePages } from '../../app/pages'
import { groupOf, pinId } from '../../app/sidebar/arrange'
import type { Asked } from '../../app/sidebar/asked'
import {
  addGroup,
  changeApp,
  isOwn,
  orderSidebar,
  pinApp,
  removeGroup,
  showGroup,
} from '../../app/sidebar/change'
import { useSidebar } from '../../app/sidebar/useSidebar'
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  Menu,
  Notice,
  Row,
  Section,
  Select,
  Sorting,
  Switch,
  toast,
  type IconName,
  type MenuGroups,
} from '../../ui'
import styles from './settings.module.css'

const SidebarDialogs = laterOn(() =>
  import('../../app/sidebar/SidebarDialogs').then((all) => all.SidebarDialogs),
)
const keys = ['railOrder', 'railHidden', 'railPins', 'railGroups', 'ownApps'] as const

interface Place {
  id: string
  title: string
  description?: string
  icon?: IconName
  tile?: React.ReactNode
  end: React.ReactNode
  menu: MenuGroups[number]['entries']
}

/** The same as dragging and right-clicking in the sidebar, in one list and by keyboard. */
export function SidebarPage() {
  const { t } = useTranslation()
  const { apps } = useApps()
  const now = usePreferences()
  const { isChanged, isLocked } = usePreferenceState()
  const { groups } = useSidebar()
  const [asked, setAsked] = useState<Asked>()
  const [adding, setAdding] = useState(false)
  const [news, setNews] = useState('')
  const list = useRef<HTMLDivElement>(null)

  const used = groups
    // As in the sidebar: a pinned app has its own place.
    .map((group) => ({
      ...group,
      apps: group.apps.filter(({ id }) => !now.railPins.includes(id)),
    }))
    .filter(({ id, apps: inside }) => inside.length > 0 || isOwn(id))
  const pinned = now.railPins.flatMap((id) => apps.find((app) => app.id === id) ?? [])
  const pages = usePages().filter(({ to }) => to !== '/')
  const pinnedPages = pages.filter(({ id }) => now.railPins.includes(id))
  const placeOf = ({ id }: { id: string }) => {
    const place = now.railOrder.indexOf(id)
    return place < 0 ? now.railOrder.length : place
  }
  const places: Place[] = [
    ...used.map((group): Place => {
      const { id, word, icon, apps: inside, hidden } = group
      return {
        id,
        title: word,
        icon,
        description:
          inside.length > 0 ? inside.map(({ name }) => name).join(', ') : t('sidebar.emptyGroup'),
        end: (
          <Switch
            label={t('sidebar.show', { name: word })}
            checked={!hidden}
            disabled={isLocked('railHidden')}
            onChange={(on) => {
              showGroup(id, on)
            }}
          />
        ),
        menu: isLocked('railGroups')
          ? []
          : [
              {
                label: t('sidebar.renameShort'),
                icon: 'pencil',
                onSelect: () => {
                  setAsked({ what: 'name', of: 'group', id })
                },
              },
              {
                label: t('sidebar.changeIcon'),
                icon: 'shapes',
                onSelect: () => {
                  setAsked({ what: 'icon', of: 'group', id })
                },
              },
              ...(isOwn(id)
                ? [
                    {
                      label: t('sidebar.removeGroup'),
                      icon: 'trash' as const,
                      destructive: true,
                      onSelect: () => {
                        const { railGroups, ownApps, railOrder, railHidden } = now
                        removeGroup(id)
                        toast.done(t('sidebar.groupRemoved', { name: word }), {
                          undo: () => {
                            setPreferences({ railGroups, ownApps, railOrder, railHidden })
                          },
                        })
                      },
                    },
                  ]
                : []),
            ],
      }
    }),
    ...pinnedPages.map(({ id, title, icon }): Place => ({
      ...{ id, title, icon, menu: [] },
      description: t('sidebar.pinnedPage'),
      end: (
        <Button
          size="small"
          disabled={isLocked('railPins')}
          onClick={() => {
            pinApp(id, false)
          }}
        >
          {t('sidebar.unpin')}
        </Button>
      ),
    })),
    ...pinned.map((app): Place => ({
      id: pinId(app.id),
      title: app.name,
      description: t('sidebar.pinned'),
      tile: <AppTile app={app} size="small" />,
      end: (
        <Button
          size="small"
          disabled={isLocked('railPins')}
          onClick={() => {
            pinApp(app.id, false)
          }}
        >
          {t('sidebar.unpin')}
        </Button>
      ),
      menu: [],
    })),
  ].sort((one, other) => placeOf(one) - placeOf(other))

  const move = (from: number, to: number) => {
    const ids = places.map(({ id }) => id)
    const [id] = ids.splice(from, 1)
    if (id === undefined) return
    ids.splice(to, 0, id)
    orderSidebar(ids)
    setNews(t('ui.movedTo', { name: places[from]?.title, place: to + 1, count: ids.length }))
  }
  const orderLocked = isLocked('railOrder')

  return (
    <Stage
      width="settings"
      title={t('settings.pages.sidebar')}
      description={t('sidebar.text')}
      actions={
        <>
          <Button
            icon="undo"
            disabled={!keys.some(isChanged)}
            onClick={() => {
              const before = Object.fromEntries(keys.map((key) => [key, now[key]]))
              setPreferences(Object.fromEntries(keys.map((key) => [key, null])))
              toast.done(t('sidebar.isDefault'), {
                undo: () => {
                  setPreferences(before)
                },
              })
            }}
          >
            {t('home.standard')}
          </Button>
          <Menu
            trigger={
              <Button icon="plus" disabled={isLocked('railPins')}>
                {t('sidebar.addPage')}
              </Button>
            }
            groups={[
              {
                entries: pages.map(({ id, title, icon }) => ({
                  label: title,
                  icon,
                  disabled: now.railPins.includes(id),
                  onSelect: () => {
                    pinApp(id, true)
                  },
                })),
              },
            ]}
          />
          <Button
            icon="plus"
            disabled={isLocked('railGroups')}
            onClick={() => {
              setAdding(true)
            }}
          >
            {t('sidebar.addGroup')}
          </Button>
        </>
      }
    >
      {keys.some(isLocked) && <Notice title={t('sidebar.locked')} text={t('sidebar.lockedText')} />}
      {places.length === 0 && (
        <EmptyState title={t('sidebar.nothing')} text={t('sidebar.nothingText')} />
      )}
      {places.length > 0 && (
        <Section title={t('sidebar.places')} description={t('sidebar.placesText')}>
          <Card>
            <div ref={list}>
              {places.map(({ id, title, description, icon, tile, end, menu }, index) => (
                <div key={id} data-sort={id} className={styles.sortable}>
                  <Row
                    title={title}
                    {...(description && { description })}
                    {...(icon && { icon })}
                    {...(tile !== undefined && { tile })}
                    end={
                      <>
                        {end}
                        <Menu
                          trigger={
                            <IconButton
                              icon="more-horizontal"
                              size="small"
                              label={t('ui.actionsFor', { name: title })}
                            />
                          }
                          groups={[
                            {
                              entries: [
                                {
                                  label: t('shell.up'),
                                  icon: 'arrow-up',
                                  disabled: index === 0 || orderLocked,
                                  onSelect: () => {
                                    move(index, index - 1)
                                  },
                                },
                                {
                                  label: t('shell.down'),
                                  icon: 'arrow-down',
                                  disabled: index === places.length - 1 || orderLocked,
                                  onSelect: () => {
                                    move(index, index + 1)
                                  },
                                },
                              ],
                            },
                            ...(menu.length > 0 ? [{ entries: menu }] : []),
                          ]}
                        />
                      </>
                    }
                  />
                </div>
              ))}
              {!orderLocked && (
                <Sorting list={list} ids={places.map(({ id }) => id)} onMove={move} />
              )}
            </div>
          </Card>
        </Section>
      )}
      {apps.length > 0 && (
        <Section title={t('apps.title')} description={t('sidebar.appsText')}>
          <Card>
            {apps.map((app) => {
              const own = now.ownApps[app.id]
              return (
                <Row
                  key={app.id}
                  tile={<AppTile app={app} size="small" />}
                  title={app.name}
                  changed={
                    own && !isLocked('ownApps')
                      ? {
                          label: t('appearance.reset', { name: app.name }),
                          onReset: () => {
                            changeApp(app.id, {
                              name: undefined,
                              group: undefined,
                              icon: undefined,
                            })
                          },
                        }
                      : undefined
                  }
                  end={
                    <>
                      <Select
                        label={t('sidebar.groupOf', { name: app.name })}
                        hideLabel
                        disabled={isLocked('ownApps')}
                        value={groupOf(app, now)}
                        onChange={(group) => {
                          changeApp(app.id, {
                            group: group === app.category ? undefined : group,
                          })
                        }}
                        options={groups.map(({ id, word }) => ({ value: id, label: word }))}
                      />
                      <Menu
                        trigger={
                          <IconButton
                            icon="more-horizontal"
                            size="small"
                            label={t('sidebar.appActions', { name: app.name })}
                          />
                        }
                        groups={[
                          {
                            entries: [
                              {
                                label: t('sidebar.renameShort'),
                                icon: 'pencil',
                                disabled: isLocked('ownApps'),
                                onSelect: () => {
                                  setAsked({ what: 'name', of: 'app', id: app.id })
                                },
                              },
                              {
                                label: t('sidebar.changeIcon'),
                                icon: 'shapes',
                                disabled: isLocked('ownApps'),
                                onSelect: () => {
                                  setAsked({ what: 'icon', of: 'app', id: app.id })
                                },
                              },
                              now.railPins.includes(app.id)
                                ? {
                                    label: t('sidebar.unpin'),
                                    icon: 'close',
                                    disabled: isLocked('railPins'),
                                    onSelect: () => {
                                      pinApp(app.id, false)
                                    },
                                  }
                                : {
                                    label: t('sidebar.pin'),
                                    icon: 'arrow-left',
                                    disabled: isLocked('railPins'),
                                    onSelect: () => {
                                      pinApp(app.id, true)
                                    },
                                  },
                            ],
                          },
                        ]}
                      />
                    </>
                  }
                />
              )
            })}
          </Card>
        </Section>
      )}
      <p className="visuallyHidden" aria-live="polite">
        {news}
      </p>
      {adding && (
        <NameDialog
          title={t('sidebar.addGroup')}
          description={t('sidebar.addGroupText')}
          confirm={t('sidebar.addGroup')}
          onClose={() => {
            setAdding(false)
          }}
          onName={(name) => {
            addGroup(name.trim())
            return Promise.resolve(true)
          }}
        />
      )}
      {asked && (
        <Suspense>
          <SidebarDialogs
            asked={asked}
            onClose={() => {
              setAsked(undefined)
            }}
          />
        </Suspense>
      )}
    </Stage>
  )
}
