import type { App, HostList, HostListKind } from '@let-there-be/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { Stage } from '../../app/shell'
import { NotFoundPage } from '../../pages/errors/ErrorPages'
import {
  Button,
  buttonClass,
  ConfirmDialog,
  DirectoryCard,
  Disclosure,
  EmptyState,
  Icon,
  Notice,
  Row,
  SearchField,
  Section,
  Segmented,
  toast,
} from '../../ui'
import { act, actConfirmed, useRead } from '../service'
import { EntrySheet } from './EntrySheet'
import { above, isOfNode, isSingle, listGroups, listKinds } from './lists'
import { Entries, MoreRights, Settings, type Ways } from './Lists'
import { useHosts, useMachineActions } from './machines'
import { OwnCertificate } from './OwnCertificate'
import styles from './proxmox.module.css'
import { NoUpdates, Sources } from './Sources'
import { queryOf, type Which } from './which'

/** Everything a host and its cluster can be told besides machines. */
function Overview({ app }: { app: App }) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const words = search.trim().toLowerCase()
  const groups = listGroups
    .map(([group, kinds]) => ({
      group,
      kinds: kinds.filter((kind) =>
        [t(`entries.kinds.${kind}.title`), t(`entries.kinds.${kind}.text`), kind].some((text) =>
          text.toLowerCase().includes(words),
        ),
      ),
    }))
    .filter(({ kinds }) => kinds.length > 0)
  return (
    <Stage title={t('entries.title')} description={t('entries.text')}>
      <SearchField label={t('entries.search')} value={search} onSearch={setSearch} />
      {groups.map(({ group, kinds }) => (
        <Section key={group} title={t(`entries.groups.${group}`)}>
          <DirectoryCard>
            {kinds.map((kind) => (
              <Row
                key={kind}
                title={t(`entries.kinds.${kind}.title`)}
                description={t(`entries.kinds.${kind}.text`)}
                link={<Link to="/a/$app/$" params={{ app: app.id, _splat: `admin/${kind}` }} />}
              />
            ))}
          </DirectoryCard>
        </Section>
      ))}
      {groups.length === 0 && <p className={styles.explain}>{t('ui.noMatch')}</p>}
    </Stage>
  )
}

/** What the host has written down, and does only when somebody says so. */
function Waiting({ app, which, waiting }: { app: App; which: Which; waiting: string }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const actions = useMachineActions(app)
  const [asked, setAsked] = useState(false)
  const { kind, node } = which
  // Virtual networks are one thing for all hosts.
  const input = kind === 'network' ? { kind, node } : { kind }
  const object = kind === 'network' ? (node ?? '') : 'cluster'
  const what = kind === 'network' ? 'network' : 'nets'
  const forget = () =>
    attempt(t('entries.failed.forget'), async () => {
      await actConfirmed(app, { action: 'changes.forget', object }, input)
      toast.done(t('machines.forgotten'))
    })
  return (
    <>
      <Notice
        title={t('entries.waiting')}
        text={t(`entries.waitingText.${what}`)}
        actions={
          actions.can('changes.apply') && (
            <>
              <Button size="small" onClick={() => void forget()}>
                {t('machines.forget')}
              </Button>
              <Button
                size="small"
                look="primary"
                onClick={() => {
                  setAsked(true)
                }}
              >
                {t('entries.apply')}
              </Button>
            </>
          )
        }
      />
      <Disclosure label={t('entries.whatChanges')}>
        <pre className={styles.change}>{waiting}</pre>
      </Disclosure>
      {asked && (
        <ConfirmDialog
          open
          onClose={() => {
            setAsked(false)
          }}
          title={t(`entries.askApply.${what}`, { name: node })}
          description={t(`entries.askApplyText.${what}`)}
          confirm={t('entries.apply')}
          {...(kind === 'network' && {
            typed: { text: object, label: t('users.typeName', { name: object }) },
          })}
          onConfirm={() => {
            setAsked(false)
            const deed = { action: 'changes.apply', object, typed: object }
            void actions.follow(t('entries.failed.apply'), t('entries.done.apply'), () =>
              actConfirmed(app, deed, input),
            )
          }}
        />
      )}
    </>
  )
}

/** One of the lists, whichever it is. */
function ListPage({
  app,
  kind,
  parent,
  opened,
}: {
  app: App
  kind: HostListKind
  parent: string | undefined
  opened: string | undefined
}) {
  const { t } = useTranslation()
  const hosts = useHosts(app)
  const navigate = useNavigate()
  const { can, follow } = useMachineActions(app)
  const [chosen, setChosen] = useState('')
  const [making, setMaking] = useState(false)
  const nodes = (hosts.data?.nodes ?? []).filter(({ online }) => online).map(({ name }) => name)
  const node = isOfNode(kind) ? (nodes.find((one) => one === chosen) ?? nodes[0]) : undefined
  const which: Which = { kind, node, in: parent }
  const from = useRead<HostList>(app, 'list', queryOf(which), {
    every: 30,
    off: isOfNode(kind) && node === undefined,
  })
  const list = from.data
  const outer = above(kind)
  const to = (path: readonly string[]) => ({
    ...{ to: '/a/$app/$' as const },
    params: { app: app.id, _splat: ['admin', ...path].join('/') },
  })
  const ways: Ways = {
    go: (path) => void navigate(to(path)),
    link: (path) => <Link {...to(path)} />,
  }
  const mayMake = can('entry.make') && list?.make != null && list.lacks === null
  const back = outer ? `admin/${outer}` : 'admin'
  const make = mayMake && (
    <Button
      look="primary"
      icon="plus"
      onClick={() => {
        setMaking(true)
      }}
    >
      {t('entries.make')}
    </Button>
  )
  return (
    <Stage
      title={parent ?? t(`entries.kinds.${kind}.title`)}
      description={t(`entries.kinds.${kind}.text`)}
      width={isSingle(kind) ? 'settings' : 'full'}
      actions={
        <>
          <Link
            to="/a/$app/$"
            params={{ app: app.id, _splat: back }}
            className={buttonClass({ icon: true })}
          >
            <Icon name="arrow-left" size={16} />
            {outer ? t(`entries.kinds.${outer}.title`) : t('entries.title')}
          </Link>
          {kind === 'updates' && can('updates.look') && list?.lacks === null && node && (
            <Button
              icon="reload"
              onClick={() =>
                void follow(t('entries.failed.look'), t('entries.done.look'), () =>
                  act(app, 'updates.look', { node }),
                )
              }
            >
              {t('entries.look')}
            </Button>
          )}
          {kind === 'certificates' && can('certificate.set') && list?.lacks === null && node && (
            <OwnCertificate
              app={app}
              node={node}
              isOwn={list.entries.some(({ id }) => id === 'pveproxy-ssl.pem')}
            />
          )}
          {make}
        </>
      }
    >
      {isOfNode(kind) && nodes.length > 1 && node && (
        <Segmented
          label={t('hosts.host')}
          value={node}
          onChange={setChosen}
          options={nodes.map((value) => ({ value, label: value }))}
        />
      )}
      <Loaded from={from}>
        {(found) => (
          <>
            {found.lacks !== null && <MoreRights right={found.lacks} />}
            {found.waiting !== null && <Waiting app={app} which={which} waiting={found.waiting} />}
            {kind === 'updates' && node && (
              <NoUpdates
                app={app}
                node={node}
                mayChange={can('source.free') && found.lacks === null}
              />
            )}
            {kind === 'updates' && found.entries.length > 0 && (
              <p className={styles.explain}>{t('entries.install')}</p>
            )}
            {isSingle(kind) ? (
              <Settings
                key={node ?? ''}
                app={app}
                which={which}
                list={found}
                mayChange={can('entry.change') && found.lacks === null}
              />
            ) : found.entries.length === 0 ? (
              <EmptyState
                title={t(kind === 'updates' ? 'entries.current' : 'entries.none')}
                text={t(`entries.kinds.${kind}.text`)}
                action={make}
              />
            ) : (
              <Entries app={app} which={which} list={found} opened={opened} ways={ways} />
            )}
            {kind === 'updates' && node && (
              <Sources
                app={app}
                node={node}
                mayChange={can('source.switch') && found.lacks === null}
              />
            )}
            {making && (
              <EntrySheet
                app={app}
                which={which}
                list={found}
                onClose={() => {
                  setMaking(false)
                }}
              />
            )}
          </>
        )}
      </Loaded>
    </Stage>
  )
}

/** Everything under `/a/<proxmox>/admin/`: `users`, `users/marco@pve`, `keys/marco@pve/home`. */
export function AdminPages({ app, path }: { app: App; path: readonly string[] }) {
  const [wanted, ...rest] = path
  if (!wanted) return <Overview app={app} />
  const kind = listKinds.find((one) => one === wanted)
  const isInner = kind !== undefined && above(kind) !== undefined
  // A pool can lie in another one, and then has a slash in its name.
  const [parent, ...ids] = isInner
    ? kind === 'members'
      ? [rest.join('/')]
      : rest
    : [undefined, ...rest]
  if (!kind || (isInner && !parent)) return <NotFoundPage />
  const opened = ids.join('/')
  return (
    <ListPage
      // The next list begins without the search and the sheets of the last one.
      key={`${kind} ${parent ?? ''}`}
      app={app}
      kind={kind}
      parent={parent}
      opened={opened || undefined}
    />
  )
}
