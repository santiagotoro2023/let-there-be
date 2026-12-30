import type { CatalogueEntry } from '@let-there-be/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { categories, categoryIds, type Category } from '../../app/categories'
import { ListPanel, Stage } from '../../app/shell'
import { usePreferences, setPreferences } from '../../app/preferences'
import { useViewer } from '../../app/session'
import { logoOf } from '../../art/appLogos'
import { AppStatus, AppTile, shortAddress, useApps } from '../../app/apps'
import { Loaded } from '../../app/Loaded'
import { useCatalogue } from '../../server/queries'
import type { Language } from '../../i18n'
import {
  Button,
  DirectoryCard,
  EmptyState,
  Icon,
  LogoTile,
  Notice,
  PanelCard,
  Row,
  SearchField,
  Section,
  Segmented,
  Tabs,
} from '../../ui'
import { ConnectSheet } from './ConnectSheet'
import styles from './apps.module.css'

const filters = ['all', 'install', 'full', 'tile'] as const
type Filter = (typeof filters)[number]

const fits: Record<Filter, (entry: CatalogueEntry) => boolean> = {
  all: () => true,
  install: ({ install }) => install,
  full: ({ level }) => level === 'full',
  tile: ({ level }) => level === 'tile',
}

/** "Connected" and "Add app" (docs/SCREENS.md section 6). */
function AppsTabs({
  tab,
  children,
  end,
}: { tab: 'connected' | 'add' } & Pick<Parameters<typeof Tabs>[0], 'children' | 'end'>) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { apps } = useApps()
  const { admin } = useViewer()
  return (
    <Tabs
      label={t('apps.title')}
      value={tab}
      onChange={(next) => void navigate({ to: next === 'add' ? '/add' : '/apps' })}
      tabs={[
        { value: 'connected', label: t('apps.connected'), count: apps.length },
        ...(admin ? [{ value: 'add' as const, label: t('apps.add') }] : []),
      ]}
      end={end}
      panel={tab}
    >
      {children}
    </Tabs>
  )
}

/** The other apps are easier once there is a host for them. A suggestion, no condition. */
function ProxmoxFirst() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { apps } = useApps()
  const { closedHints } = usePreferences()
  if (closedHints.includes('proxmox') || apps.some(({ connector }) => connector === 'proxmox')) {
    return null
  }
  return (
    <Notice
      title={t('hostGuide.first')}
      text={t('hostGuide.firstText')}
      actions={
        <>
          <Button
            onClick={() => {
              setPreferences({ closedHints: [...closedHints, 'proxmox'] })
            }}
          >
            {t('hostGuide.none')}
          </Button>
          <Button
            look="primary"
            onClick={() =>
              void navigate({ to: '/guide/proxmox/$step', params: { step: 'rights' } })
            }
          >
            {t('hostGuide.begin')}
          </Button>
        </>
      }
    />
  )
}

export function AddAppPage() {
  return <Loaded from={useCatalogue()}>{({ apps }) => <Directory catalogue={apps} />}</Loaded>
}

function Directory({ catalogue }: { catalogue: readonly CatalogueEntry[] }) {
  const { t, i18n } = useTranslation()
  const { apps } = useApps()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [category, setCategory] = useState<Category>()
  const [connecting, setConnecting] = useState(false)
  const language = i18n.language as Language

  // A filter that would show nothing, or everything, helps nobody.
  const useful = filters.filter(
    (id) => id === 'all' || (catalogue.some(fits[id]) && !catalogue.every(fits[id])),
  )

  const words = search.trim().toLowerCase()
  const found = catalogue.filter(
    (entry) =>
      fits[filter](entry) &&
      `${entry.name} ${entry.summary[language]} ${t(`category.${entry.category}`)}`
        .toLowerCase()
        .includes(words),
  )
  const shown = categoryIds
    .filter((id) => !category || id === category)
    .map((id) => ({ id, entries: found.filter((entry) => entry.category === id) }))
    .filter(({ entries }) => entries.length > 0)

  const choose = (next: Category | undefined) => ({
    'aria-current': category === next ? ('true' as const) : undefined,
    onClick: () => {
      setCategory(next)
    },
  })

  return (
    <>
      <ListPanel title={t('apps.categories')}>
        <PanelCard
          title={t('apps.all')}
          lead={<Icon name="grid-3x3" />}
          end={found.length}
          link={<button type="button" {...choose(undefined)} />}
        />
        {categoryIds.map((id) => (
          <PanelCard
            key={id}
            title={t(`category.${id}`)}
            lead={<Icon name={categories[id].icon} />}
            end={found.filter((entry) => entry.category === id).length}
            link={<button type="button" {...choose(id)} />}
          />
        ))}
      </ListPanel>
      <Stage title={t('apps.title')} description={t('apps.addText')}>
        <AppsTabs
          tab="add"
          end={
            <div className={styles.search}>
              <SearchField label={t('apps.search')} value={search} onSearch={setSearch} />
            </div>
          }
        >
          {useful.length > 1 && (
            <div className={styles.filters}>
              <Segmented
                label={t('apps.filter')}
                value={filter}
                onChange={setFilter}
                options={useful.map((value) => ({ value, label: t(`apps.filters.${value}`) }))}
              />
            </div>
          )}
          {!words && !category && filter === 'all' && <ProxmoxFirst />}
          {!words && !category && filter === 'all' && (
            <DirectoryCard>
              <Row
                wide
                tile={<LogoTile name="+" size="large" />}
                title={t('apps.anyApp')}
                description={t('apps.anyAppText')}
                onClick={() => {
                  setConnecting(true)
                }}
              />
            </DirectoryCard>
          )}
          {shown.map(({ id, entries }) => (
            <Section key={id} title={t(`category.${id}`)} count={entries.length}>
              <DirectoryCard>
                {entries.map((entry) => (
                  <Row
                    key={entry.id}
                    tile={<LogoTile name={entry.name} logo={logoOf(entry.id)} size="large" />}
                    title={entry.name}
                    description={entry.summary[language]}
                    value={t(
                      apps.some((app) => app.entry === entry.id)
                        ? 'apps.alreadyHere'
                        : `apps.level.${entry.level}`,
                    )}
                    link={<Link to="/add/$id" params={{ id: entry.id }} />}
                  />
                ))}
              </DirectoryCard>
            </Section>
          ))}
          {shown.length === 0 && (
            <EmptyState
              title={t('apps.nothing')}
              text={t('apps.nothingText')}
              action={
                <Button
                  onClick={() => {
                    setSearch('')
                    setFilter('all')
                    setCategory(undefined)
                  }}
                >
                  {t('apps.clear')}
                </Button>
              }
            />
          )}
        </AppsTabs>
        {connecting && (
          <ConnectSheet
            onClose={() => {
              setConnecting(false)
            }}
          />
        )}
      </Stage>
    </>
  )
}

/** From this many on, the groups get titles. Fewer would be a title for every app. */
const many = 13

export function ConnectedPage() {
  const { t } = useTranslation()
  const { apps } = useApps()
  const { admin } = useViewer()
  const [search, setSearch] = useState('')
  const words = search.trim().toLowerCase()
  const found = apps.filter(({ name, category, address }) =>
    `${name} ${t(`category.${category}`)} ${shortAddress(address)}`.toLowerCase().includes(words),
  )
  // In the order of the sidebar.
  const groups = categoryIds
    .map((id) => ({ id, apps: found.filter(({ category }) => category === id) }))
    .filter((group) => group.apps.length > 0)
  const isLong = apps.length >= many
  const row = (app: (typeof apps)[number]) => (
    <Row
      key={app.id}
      tile={<AppTile app={app} size="large" />}
      title={app.name}
      description={
        isLong
          ? shortAddress(app.address)
          : `${t(`category.${app.category}`)}, ${shortAddress(app.address)}`
      }
      end={<AppStatus state={app.state} />}
      link={<Link to="/a/$app" params={{ app: app.id }} />}
    />
  )
  return (
    <Stage title={t('apps.title')} description={t('apps.connectedText')}>
      <AppsTabs
        tab="connected"
        {...(apps.length > 0 && {
          end: (
            <div className={styles.search}>
              <SearchField label={t('apps.search')} value={search} onSearch={setSearch} />
            </div>
          ),
        })}
      >
        {apps.length === 0 && (
          <EmptyState
            title={t('home.emptyTitle')}
            text={t(admin ? 'home.empty' : 'home.emptyGuest')}
          />
        )}
        {apps.length > 0 && found.length === 0 && (
          <EmptyState
            title={t('apps.nothing')}
            text={t('apps.nothingText')}
            action={
              <Button
                onClick={() => {
                  setSearch('')
                }}
              >
                {t('apps.clear')}
              </Button>
            }
          />
        )}
        {!isLong && found.length > 0 && (
          <DirectoryCard>{groups.flatMap((group) => group.apps.map(row))}</DirectoryCard>
        )}
        {isLong &&
          groups.map((group) => (
            <Section key={group.id} title={t(`category.${group.id}`)} count={group.apps.length}>
              <DirectoryCard>{group.apps.map(row)}</DirectoryCard>
            </Section>
          ))}
      </AppsTabs>
    </Stage>
  )
}
