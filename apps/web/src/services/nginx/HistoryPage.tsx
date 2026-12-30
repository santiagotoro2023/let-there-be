import type { App, WebChanges, WebWish } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { Stage } from '../../app/shell'
import { useLocale, writtenAt } from '../../i18n/format'
import { Button, EmptyState, Table } from '../../ui'
import { useRead } from '../service'
import { Review } from './Review'
import { State } from './State'
import { mayChange, useWeb } from './web'

type Change = WebChanges['changes'][number]

/** What was changed from here, and the way back to how it was before. */
export function HistoryPage({ app }: { app: App }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const web = useWeb(app)
  const from = useRead<WebChanges>(app, 'changes', {}, { every: 30 })
  const [wish, setWish] = useState<WebWish>()
  const names = ({ files }: Change) => files.map((one) => one.replace(/^.*\//, '')).join(', ')
  return (
    <Stage title={t('web.history')} description={t('web.historyText')}>
      {web.data && <State app={app} server={web.data} />}
      <Loaded from={from}>
        {({ changes }) =>
          changes.length === 0 ? (
            <EmptyState title={t('web.noHistory')} text={t('web.noHistoryText')} />
          ) : (
            <Table<Change>
              label={t('web.history')}
              entries={changes}
              idOf={({ id }) => id}
              nameOf={names}
              sortedBy={{ id: 'at', desc: true }}
              columns={[
                {
                  ...{ id: 'at', header: t('web.when') },
                  cell: ({ at }) => writtenAt(locale, at),
                  sortBy: ({ at }) => at,
                },
                { ...{ id: 'files', header: t('web.files') }, cell: names, sortBy: names },
                {
                  ...{ id: 'state', header: t('web.outcome') },
                  cell: ({ state }) =>
                    t(
                      state === 'kept'
                        ? 'web.kept'
                        : state === 'open'
                          ? 'web.waits'
                          : 'web.wentBack',
                    ),
                  sortBy: ({ state }) => state,
                },
                {
                  ...{ id: 'back', header: t('web.wayBack'), align: 'end' },
                  cell: ({ id, state }) =>
                    mayChange(app) &&
                    state === 'kept' && (
                      <Button
                        size="small"
                        disabled={web.data?.waiting !== null}
                        onClick={() => {
                          setWish({ before: id })
                        }}
                      >
                        {t('web.goBack')}
                      </Button>
                    ),
                },
              ]}
            />
          )
        }
      </Loaded>
      {wish && (
        <Review
          app={app}
          wish={wish}
          onClose={() => {
            setWish(undefined)
          }}
        />
      )}
    </Stage>
  )
}
