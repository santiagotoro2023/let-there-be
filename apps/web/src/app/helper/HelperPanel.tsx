import type { Chat, HelperState } from '@let-there-be/shared'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { refusal } from '../../server/api'
import { useChat, useChatActions, useChats, useWriting } from '../../services/chat/chats'
import { Conversation } from '../../services/chat/Conversation'
import { Button, Composer, Icon, IconButton, LinkButton, Menu, Notice } from '../../ui'
import { useApps } from '../apps'
import { shownKeys, useKeys } from '../keys'
import { useViewer } from '../session'
import { useStageName } from '../shell'
import styles from './HelperPanel.module.css'
import { changeHelper, useHelperPanel } from './open'
import { readPage } from './readPage'
import { usePlaces, useSuggestions } from './useAsking'

const list = '/helper/chats'
/** Older ones are in the list of the app that the model runs in. */
const lately = 10

/** A chat beside the page that knows the page (docs/HELPER.md). */
export function HelperPanel({ helper }: { helper: HelperState }) {
  const { t } = useTranslation()
  const { keyFor } = useKeys()
  const id = useHelperPanel()?.chat
  const chat = useChat(id ?? '', { off: !id })
  const earlier = useChats(list, '', lately).data?.chats ?? []
  const panel = useRef<HTMLElement>(null)
  const isGone = refusal(chat.error)?.code === 'not_found'
  const begin = (next?: string) => {
    changeHelper({ chat: next, askedAt: undefined })
    // The button may be gone now, and the next thing they do is to write.
    panel.current?.querySelector('textarea')?.focus()
  }
  return (
    <aside
      ref={panel}
      className={styles.helper}
      aria-label={t('help.keys.helper')}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return
        changeHelper({ open: false })
        document.querySelector<HTMLElement>('[data-helper]')?.focus()
      }}
    >
      <div className={styles.head}>
        <h2 className={styles.title}>{t('help.keys.helper')}</h2>
        {earlier.length > 0 && (
          <Menu
            trigger={<IconButton icon="clock" label={t('helper.earlier')} />}
            groups={[
              {
                label: t('helper.earlier'),
                entries: earlier.map(({ id: one, title }) => ({
                  label: title,
                  leads: true,
                  onSelect: () => {
                    begin(one)
                  },
                })),
              },
            ]}
          />
        )}
        {id && (
          <IconButton
            icon="plus"
            label={t('helper.new')}
            onClick={() => {
              begin()
            }}
          />
        )}
        <IconButton
          icon="close"
          label={t('ui.close')}
          keys={shownKeys(keyFor('helper'))}
          onClick={() => {
            changeHelper({ open: false })
          }}
        />
      </div>
      {/* One that was deleted elsewhere is as good as none. */}
      <Talk key={id ?? 'new'} helper={helper} chat={isGone ? undefined : chat.data} />
    </aside>
  )
}

function Talk({ helper, chat }: { helper: HelperState; chat: Chat | undefined }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { admin } = useViewer()
  const { appOf } = useApps()
  const suggestions = useSuggestions()
  const places = usePlaces()
  const name = useStageName()
  const path = useRouterState({ select: ({ location }) => location.pathname })
  const askedAt = useHelperPanel()?.askedAt
  /** The page that somebody does not want it to see. */
  const [hidden, setHidden] = useState<string>()
  const { begin, ask, stop } = useChatActions(list)
  const writing = useWriting(chat ?? { id: '', isWriting: false })
  const isWriting = chat?.isWriting ?? false
  const isSeen = hidden !== path

  const send = async (text?: string, instead?: string) => {
    const page = isSeen ? readPage(name, path) : undefined
    const question = { places, ...(page && { page }), ...(text !== undefined && { text }) }
    const worked = chat
      ? await ask(chat.id, { ...question, ...(instead && { instead }) })
      : await begin({ ...question, text: text ?? '' }, (id) => {
          changeHelper({ chat: id })
        })
    if (worked) changeHelper({ askedAt: path })
    return worked
  }

  const last = chat?.messages.at(-1)?.problem
  const isSilent =
    appOf(helper.app)?.state === 'unreachable' || (last?.code === 'unreachable' && !last.detail)
  return (
    <>
      {chat ? (
        <Conversation
          chat={chat}
          messages={chat.messages}
          writing={writing}
          narrow
          onAgain={isWriting ? undefined : (instead, text) => send(text, instead)}
        />
      ) : (
        <div className={styles.empty} />
      )}
      <div className={styles.foot}>
        {isSilent && (
          <Notice
            title={t('helper.silent', { name: helper.name })}
            text={t('helper.silentText')}
            actions={
              admin && (
                <Button
                  size="small"
                  onClick={() =>
                    void navigate({ to: '/settings/$page', params: { page: 'helper' } })
                  }
                >
                  {t('helper.settings')}
                </Button>
              )
            }
          />
        )}
        {!isWriting && askedAt !== path && (
          <ul className={styles.suggestions} aria-label={t('helper.suggestions')}>
            {suggestions.map((question) => (
              <li key={question}>
                <Button size="small" onClick={() => void send(question)}>
                  {question}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {helper.away && !chat && (
          <p className={styles.away}>{t('helper.away', { where: helper.away })}</p>
        )}
        {name && (
          <p className={styles.seen}>
            <Icon name={isSeen ? 'eye' : 'eye-off'} size={16} />
            {isSeen ? (
              <>
                <span className={styles.name}>{t('helper.sees', { name })}</span>
                <IconButton
                  icon="close"
                  size="small"
                  look="quiet"
                  label={t('helper.hide', { name })}
                  onClick={() => {
                    setHidden(path)
                  }}
                />
              </>
            ) : (
              <LinkButton
                onClick={() => {
                  setHidden(undefined)
                }}
              >
                {t('helper.show', { name })}
              </LinkButton>
            )}
          </p>
        )}
        <Composer
          label={t('chat.message')}
          placeholder={t('helper.placeholder')}
          sendLabel={t('chat.send')}
          draft="helper"
          onSend={send}
          {...(isWriting &&
            chat && { stop: { label: t('chat.stop'), onStop: () => void stop(chat.id) } })}
        />
      </div>
    </>
  )
}
