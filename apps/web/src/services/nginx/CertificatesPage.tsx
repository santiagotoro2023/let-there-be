import type { App, WebCertificate, WebCertificates } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { Stage } from '../../app/shell'
import { dayIn, useLocale } from '../../i18n/format'
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Notice,
  Status,
  Table,
  toast,
  type MenuGroups,
} from '../../ui'
import { actConfirmed } from '../service'
import { BringSheet, NewCertificateSheet } from './CertificateSheets'
import {
  certificateTitle,
  daysLeft,
  mayCertify,
  useCertificates,
  useCertificateState,
  useFetching,
} from './certificates'
import { State } from './State'
import { useWeb } from './web'
import { WaySheet } from './WaySheet'

type Open =
  | { what: 'way' | 'new' }
  | { what: 'bring'; name?: string }
  | { what: 'delete'; one: WebCertificate }

function List({
  app,
  all: { certificates, running },
  onOpen,
}: {
  app: App
  all: WebCertificates
  onOpen: (open: Open) => void
}) {
  const { t } = useTranslation()
  const locale = useLocale()
  const state = useCertificateState()
  const fetch = useFetching(app)
  const menuOf = (one: WebCertificate): MenuGroups =>
    one.how === 'elsewhere' || !mayCertify(app)
      ? []
      : [
          {
            entries: [
              one.how === 'brought'
                ? {
                    ...{ label: t('certificates.replace'), icon: 'upload', leads: true },
                    onSelect: () => {
                      onOpen({ what: 'bring', name: one.name })
                    },
                  }
                : {
                    ...{ label: t('certificates.renew'), icon: 'reload' },
                    disabled: running !== null,
                    onSelect: () => void fetch('certificate.renew', { name: one.name }),
                  },
            ],
          },
          {
            entries: [
              {
                ...{ label: t('certificates.delete'), icon: 'trash', destructive: true },
                ...{ leads: true, disabled: one.sites.length > 0 },
                onSelect: () => {
                  onOpen({ what: 'delete', one })
                },
              },
            ],
          },
        ]
  const failed = certificates.filter(({ problem }) => problem)
  return (
    <>
      {failed.map((one) => (
        <Notice
          key={one.chain}
          title={t('certificates.notRenewedFor', { names: certificateTitle(one) })}
          text={t('certificates.words', { words: one.problem, date: dayIn(locale, one.until) })}
        />
      ))}
      <Table<WebCertificate>
        label={t('certificates.title')}
        entries={certificates}
        idOf={({ chain }) => chain}
        nameOf={certificateTitle}
        sortedBy={{ id: 'until', desc: false }}
        menu={menuOf}
        columns={[
          {
            ...{ id: 'names', header: t('web.names') },
            cell: certificateTitle,
            sortBy: certificateTitle,
          },
          {
            ...{ id: 'state', header: t('apps.state') },
            cell: (one) => <Status {...state(one)} />,
            sortBy: (one) => state(one).word,
          },
          {
            ...{ id: 'until', header: t('certificates.until') },
            cell: (one) =>
              daysLeft(one) < 0
                ? dayIn(locale, one.until)
                : t('certificates.untilDays', {
                    ...{ date: dayIn(locale, one.until), count: daysLeft(one) },
                  }),
            sortBy: ({ until }) => until,
          },
          {
            ...{ id: 'sites', header: t('web.sites') },
            cell: ({ sites }) => sites.join(', ') || t('certificates.unused'),
            sortBy: ({ sites }) => sites.length,
          },
          {
            ...{ id: 'how', header: t('certificates.renewal') },
            cell: ({ how }) => t(`certificates.hows.${how}`),
            sortBy: ({ how }) => how,
          },
          {
            ...{ id: 'issuer', header: t('certificates.issuer') },
            cell: ({ issuer }) => issuer,
            sortBy: ({ issuer }) => issuer,
          },
        ]}
      />
    </>
  )
}

/** What browsers trust a site by: got from an authority and renewed by itself, or brought. */
export function CertificatesPage({ app }: { app: App }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const web = useWeb(app)
  const from = useCertificates(app)
  const [open, setOpen] = useState<Open>()
  const close = () => {
    setOpen(undefined)
  }
  const way = from.data?.way
  const may = mayCertify(app) && from.data !== undefined
  const setUp = (
    <Button
      look="primary"
      onClick={() => {
        setOpen({ what: 'way' })
      }}
    >
      {t('certificates.setUp')}
    </Button>
  )
  return (
    <Stage
      title={t('certificates.title')}
      description={t('certificates.text')}
      actions={
        may && (
          <>
            <Button
              onClick={() => {
                setOpen({ what: 'bring' })
              }}
            >
              {t('certificates.bring')}
            </Button>
            {way && (
              <>
                <Button
                  onClick={() => {
                    setOpen({ what: 'way' })
                  }}
                >
                  {t('certificates.way')}
                </Button>
                <Button
                  look="primary"
                  icon="plus"
                  disabled={from.data.running !== null}
                  onClick={() => {
                    setOpen({ what: 'new' })
                  }}
                >
                  {t('certificates.new')}
                </Button>
              </>
            )}
          </>
        )
      }
    >
      {web.data && <State app={app} server={web.data} />}
      <Loaded from={from}>
        {(all) => (
          <>
            {all.running && (
              <Status tone="idle" word={t('certificates.running', { name: all.running })} />
            )}
            {all.certificates.length === 0 ? (
              <EmptyState
                title={t('certificates.none')}
                text={t(all.way ? 'certificates.noneText' : 'certificates.noWayText')}
                {...(may && !all.way && { action: setUp })}
              />
            ) : (
              <>
                {may && !all.way && (
                  <Notice
                    title={t('certificates.noWay')}
                    text={t('certificates.noWayText')}
                    actions={setUp}
                  />
                )}
                <List app={app} all={all} onOpen={setOpen} />
              </>
            )}
          </>
        )}
      </Loaded>
      {from.data && open?.what === 'way' && (
        <WaySheet app={app} way={from.data.way} onClose={close} />
      )}
      {from.data && open?.what === 'new' && (
        <NewCertificateSheet app={app} all={from.data} onClose={close} />
      )}
      {from.data && open?.what === 'bring' && (
        <BringSheet app={app} all={from.data} name={open.name} onClose={close} />
      )}
      {open?.what === 'delete' && (
        <ConfirmDialog
          open
          destructive
          onClose={close}
          title={t('certificates.ask', { names: certificateTitle(open.one) })}
          description={t('certificates.askText')}
          confirm={t('certificates.delete')}
          onConfirm={() => {
            const { name } = open.one
            close()
            void attempt(t('certificates.notDeleted'), async () => {
              await actConfirmed(app, { action: 'certificate.delete', object: name }, { name })
              toast.done(t('certificates.deleted'))
            })
          }}
        />
      )}
    </Stage>
  )
}
