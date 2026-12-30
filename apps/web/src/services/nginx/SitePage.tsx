import type { App, WebServer, WebSite, WebWish } from '@let-there-be/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { Stage } from '../../app/shell'
import {
  Button,
  buttonClass,
  Card,
  EmptyState,
  IconButton,
  LogView,
  Menu,
  Notice,
  Row,
  Section,
  Segmented,
  Status,
} from '../../ui'
import { useRead } from '../service'
import styles from './nginx.module.css'
import { Review } from './Review'
import { draftOf, formOf } from './siteDraft'
import { SiteFields } from './SiteFields'
import { State } from './State'
import {
  leadsTo,
  mayChange,
  pathTo,
  siteId,
  siteTitle,
  useReplies,
  useSiteState,
  useWeb,
} from './web'

const filePath = (path: string) => `files/${pathTo(path)}`

function Log({ app, site }: { app: App; site: WebSite }) {
  const { t } = useTranslation()
  const [which, setWhich] = useState<'accessLog' | 'errorLog'>('accessLog')
  const from = useRead<{ lines: string[] }>(app, 'log', { path: site[which] }, { every: 5 })
  return (
    <Section title={t('web.log')} description={site[which]}>
      <Segmented
        label={t('web.log')}
        value={which}
        onChange={setWhich}
        options={[
          { value: 'accessLog', label: t('web.visits') },
          { value: 'errorLog', label: t('web.errors') },
        ]}
      />
      <Loaded from={from}>
        {({ lines }) =>
          lines.length === 0 ? (
            <p className={styles.explain}>{t('web.logEmpty')}</p>
          ) : (
            <LogView label={t('web.log')} lines={lines.map((text, id) => ({ id, text }))} />
          )
        }
      </Loaded>
    </Section>
  )
}

function Settings({
  app,
  site,
  isBusy,
  onWish,
}: {
  app: App
  site: WebSite
  isBusy: boolean
  onWish: (wish: WebWish) => void
}) {
  const { t } = useTranslation()
  const before = site.form && draftOf(site.form)
  const [draft, setDraft] = useState(before)
  if (!before || !draft) return null
  const form = formOf(draft)
  const isChanged = JSON.stringify(draft) !== JSON.stringify(before)
  return (
    <Section title={t('web.settings')}>
      <Card>
        <div className={styles.padded}>
          <SiteFields
            app={app}
            draft={draft}
            onChange={(change) => {
              setDraft({ ...draft, ...change })
            }}
          />
        </div>
      </Card>
      <div className={styles.save}>
        <Button
          look="primary"
          disabled={!form || !isChanged || isBusy}
          onClick={() => {
            if (form) onWish({ form, file: site.file })
          }}
        >
          {t('web.look')}
        </Button>
      </div>
    </Section>
  )
}

function Site({ app, server, site }: { app: App; server: WebServer; site: WebSite }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const state = useSiteState(useReplies(app).data)
  const [wish, setWish] = useState<WebWish>()
  const { file, kind, isOn, names, form } = site
  const title = siteTitle(site)
  const may = mayChange(app)
  const hasForm = may && kind === 'ours'
  const isBusy = server.waiting !== null
  const address = names[0] && !names[0].startsWith('*') && names[0] !== '_' ? names[0] : undefined
  return (
    <Stage
      title={title}
      description={leadsTo(site)}
      actions={
        <>
          <Status {...state(site)} filled />
          {address && isOn && (
            <a
              className={buttonClass({})}
              href={`${site.certificate ? 'https' : 'http'}://${address}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('web.open')}
            </a>
          )}
          {may && kind !== 'foreign' && (
            <Menu
              trigger={
                <IconButton icon="more-horizontal" label={t('ui.actionsFor', { name: title })} />
              }
              groups={[
                {
                  entries: [
                    {
                      ...{ label: t(isOn ? 'web.turnOff' : 'web.turnOn'), icon: 'power' },
                      ...{ leads: true, disabled: isBusy },
                      onSelect: () => {
                        setWish({ turn: file, on: !isOn })
                      },
                    },
                  ],
                },
                {
                  entries: [
                    {
                      ...{ label: t('web.delete'), icon: 'trash', destructive: true, leads: true },
                      disabled: isBusy,
                      onSelect: () => {
                        setWish({ remove: file })
                      },
                    },
                  ],
                },
              ]}
            />
          )}
        </>
      }
    >
      <State app={app} server={server} />
      {kind === 'changed' && (
        <Notice
          title={t('web.byHand')}
          text={t('web.byHandText')}
          actions={
            may && (
              <>
                <Link
                  className={buttonClass({ size: 'small', look: 'primary' })}
                  to="/a/$app/$"
                  params={{ app: app.id, _splat: filePath(file) }}
                >
                  {t('web.editFile')}
                </Link>
                {form && (
                  <Button
                    size="small"
                    disabled={isBusy}
                    onClick={() => {
                      setWish({ form, file })
                    }}
                  >
                    {t('web.restore')}
                  </Button>
                )}
              </>
            )
          }
        />
      )}
      <Section title={t('web.about')}>
        <Card>
          {/* What stands in the form below is not said twice. */}
          {!hasForm && <Row title={t('web.names')} value={names.join(', ')} wide />}
          {!hasForm && <Row title={t('web.leadsTo')} value={leadsTo(site)} />}
          {isOn && <Row title={t('web.listens')} value={site.listen.join(', ')} />}
          <Row title={t('web.chain')} value={site.certificate || t('web.noCertificate')} wide />
          <Row
            title={t('web.file')}
            value={file}
            wide
            {...(may && {
              link: <Link to="/a/$app/$" params={{ app: app.id, _splat: filePath(file) }} />,
            })}
          />
        </Card>
        {kind === 'foreign' && <p className={styles.explain}>{t('web.foreign')}</p>}
      </Section>
      {hasForm && (
        <Settings
          key={JSON.stringify(form)}
          app={app}
          site={site}
          isBusy={isBusy}
          onWish={setWish}
        />
      )}
      {may && isOn && <Log app={app} site={site} />}
      {wish && (
        <Review
          app={app}
          wish={wish}
          onClose={() => {
            setWish(undefined)
          }}
          onDone={() => {
            if ('remove' in wish) void navigate({ to: '/a/$app', params: { app: app.id } })
          }}
        />
      )}
    </Stage>
  )
}

export function SitePage({ app, id }: { app: App; id: string }) {
  const { t } = useTranslation()
  const web = useWeb(app)
  const colon = id.lastIndexOf(':')
  const inFile =
    web.data?.sites.filter((one) => siteId(one).startsWith(id.slice(0, colon + 1))) ?? []
  // After it got another name, the only one in its file is still the same site.
  const site =
    inFile.find((one) => siteId(one) === id) ?? (inFile.length === 1 ? inFile[0] : undefined)
  if (web.data && site) return <Site app={app} server={web.data} site={site} />
  return (
    <Stage title={id.slice(colon + 1)}>
      {web.data ? (
        <EmptyState title={t('web.gone')} text={t('web.goneText')} />
      ) : (
        <Loaded from={web}>{() => null}</Loaded>
      )}
    </Stage>
  )
}
