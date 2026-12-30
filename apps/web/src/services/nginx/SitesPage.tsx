import type { App, WebServer, WebSite, WebWish } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { Stage } from '../../app/shell'
import { Button, EmptyState, Sheet, Status, Table } from '../../ui'
import styles from './nginx.module.css'
import { Review } from './Review'
import { formOf, newDraft } from './siteDraft'
import { SiteFields } from './SiteFields'
import { State } from './State'
import { leadsTo, mayChange, siteId, siteTitle, useReplies, useSiteState, useWeb } from './web'

function Sites({ app, sites }: { app: App; sites: readonly WebSite[] }) {
  const { t } = useTranslation()
  const state = useSiteState(useReplies(app).data)
  return (
    <Table<WebSite>
      label={t('web.sites')}
      entries={sites}
      idOf={siteId}
      nameOf={siteTitle}
      sortedBy={{ id: 'name', desc: false }}
      link={(site) => (
        <Link to="/a/$app/$" params={{ app: app.id, _splat: `site/${siteId(site)}` }} />
      )}
      columns={[
        { ...{ id: 'name', header: t('web.site') }, cell: siteTitle, sortBy: siteTitle },
        { ...{ id: 'target', header: t('web.leadsTo') }, cell: leadsTo, sortBy: leadsTo },
        {
          ...{ id: 'state', header: t('web.behind') },
          cell: (site) => <Status {...state(site)} />,
          sortBy: (site) => state(site).word,
        },
        {
          ...{ id: 'secure', header: t('web.encrypted') },
          cell: ({ certificate }) => t(certificate ? 'web.yes' : 'web.no'),
          sortBy: ({ certificate }) => (certificate ? 1 : 0),
        },
        {
          ...{ id: 'kind', header: t('web.madeBy') },
          cell: ({ kind }) => t(`web.kinds.${kind}`),
          sortBy: ({ kind }) => kind,
        },
      ]}
    />
  )
}

function NewSite({ app, server, onClose }: { app: App; server: WebServer; onClose: () => void }) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(() => newDraft(server.networks))
  const [wish, setWish] = useState<WebWish>()
  const form = formOf(draft)
  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title={t('web.new')}
        actions={
          <Button
            size="footer"
            look="primary"
            disabled={!form}
            onClick={() => {
              if (form) setWish({ form, file: null })
            }}
          >
            {t('web.look')}
          </Button>
        }
      >
        <SiteFields
          app={app}
          draft={draft}
          onChange={(change) => {
            setDraft({ ...draft, ...change })
          }}
        />
      </Sheet>
      {wish && (
        <Review
          app={app}
          wish={wish}
          onClose={() => {
            setWish(undefined)
          }}
          onDone={onClose}
        />
      )}
    </>
  )
}

/** Every name that NGINX answers to, and the app that it leads to. */
export function SitesPage({ app }: { app: App }) {
  const { t } = useTranslation()
  const web = useWeb(app)
  const [adding, setAdding] = useState(false)
  const add = mayChange(app) && (
    <Button
      look="primary"
      icon="plus"
      disabled={web.data?.waiting !== null}
      onClick={() => {
        setAdding(true)
      }}
    >
      {t('web.new')}
    </Button>
  )
  return (
    <Stage title={app.name} description={t('web.text')} actions={add}>
      <Loaded from={web}>
        {(server) => (
          <>
            <State app={app} server={server} />
            {server.sites.length === 0 ? (
              <EmptyState title={t('web.none')} text={t('web.noneText')} />
            ) : (
              <Sites app={app} sites={server.sites} />
            )}
            {server.unread.length > 0 && (
              <p className={styles.explain}>
                {t('web.unread', { files: server.unread.join(', ') })}
              </p>
            )}
          </>
        )}
      </Loaded>
      {adding && web.data && (
        <NewSite
          app={app}
          server={web.data}
          onClose={() => {
            setAdding(false)
          }}
        />
      )}
    </Stage>
  )
}
