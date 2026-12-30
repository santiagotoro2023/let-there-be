import type { App } from '@let-there-be/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { agoIn, minutesSince, useLocale } from '../../i18n/format'
import { Button, IconButton, PanelCard, SearchField } from '../../ui'
import { chatsOf, useChats } from '../chat/chats'
import { ServicePanel } from '../ServicePanel'
import styles from './ollama.module.css'

/** So many at a time. Nobody looks through hundreds, they search. */
const atOnce = 50

export function OllamaPanel({ app }: { app: App }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [count, setCount] = useState(atOnce)
  const { data } = useChats(chatsOf(app), search, count)
  const mayTalk = app.actions.includes('talk')
  const isEmpty = data?.chats.length === 0
  return (
    <ServicePanel
      app={app}
      tools={
        <IconButton
          icon="database"
          label={t('models.title')}
          onClick={() =>
            void navigate({ to: '/a/$app/$', params: { app: app.id, _splat: 'models' } })
          }
        />
      }
      {...(mayTalk && {
        action: {
          ...{ label: t('chat.new'), icon: 'message', keys: ['Alt', 'N'] },
          onSelect: () => void navigate({ to: '/a/$app', params: { app: app.id } }),
        },
      })}
    >
      {(!isEmpty || search) && (
        <div className={styles.search}>
          <SearchField label={t('chat.search')} value={search} onSearch={setSearch} />
        </div>
      )}
      {isEmpty && <p className={styles.nothing}>{t(search ? 'ui.noMatch' : 'chat.none')}</p>}
      {data?.chats.map(({ id, title, changedAt, isWriting, found }) => (
        <PanelCard
          key={id}
          title={title}
          second={
            isWriting ? t('chat.isWriting') : (found ?? agoIn(locale, minutesSince(changedAt)))
          }
          link={<Link to="/a/$app/$" params={{ app: app.id, _splat: `chat/${id}` }} />}
        />
      ))}
      {data?.more && (
        <div className={styles.nothing}>
          <Button
            size="small"
            onClick={() => {
              setCount(count + atOnce)
            }}
          >
            {t('ui.more')}
          </Button>
        </div>
      )}
    </ServicePanel>
  )
}
