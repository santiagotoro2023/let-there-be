import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BarStage, ListPanel } from '../../app/shell'
import {
  ask,
  deleteChat,
  helperChat,
  renameChat,
  stopWriting,
  useChats,
  type Chat,
} from '../../sample/chats'
import {
  Button,
  Composer,
  Dialog,
  IconButton,
  Menu,
  PanelCard,
  SearchField,
  TextField,
  toast,
} from '../../ui'
import { AppTools } from '../AppTools'
import styles from './chat.module.css'
import { Conversation } from './Conversation'

const models = ['small', 'large'] as const

function RenameDialog({ chat, onClose }: { chat: Chat; onClose: () => void }) {
  const { t } = useTranslation()
  const [title, setTitle] = useState(chat.title)
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('chat.renameTitle')}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            size="footer"
            look="primary"
            disabled={!title.trim()}
            onClick={() => {
              renameChat(chat.id, title.trim())
              onClose()
            }}
          >
            {t('chat.rename')}
          </Button>
        </>
      }
    >
      <TextField
        label={t('documents.title')}
        value={title}
        onChange={(event) => {
          setTitle(event.target.value)
        }}
      />
    </Dialog>
  )
}

/**
 * Chats with a local model. Laid out as reference/01. The return type is written out because the
 * types of the router would otherwise go round in a circle.
 */
export function ChatPage(): ReactNode {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { app = 'ollama', chat: id } = useParams({ strict: false })
  const chats = useChats()
  const [search, setSearch] = useState('')
  const [model, setModel] = useState<(typeof models)[number]>('small')
  const [renaming, setRenaming] = useState(false)
  const chat = chats.find((one) => one.id === id)
  const words = search.trim().toLowerCase()
  const fresh = () => void navigate({ to: '/a/$app', params: { app } })

  const send = (text: string) => {
    const to = chat?.id ?? `chat-${String(chats.length + 1)}`
    ask(to, text, [{ kind: 'text', text: t('chat.sampleAnswer') }], text.slice(0, 48))
    if (!chat) void navigate({ to: '/a/$app/chat/$chat', params: { app, chat: to } })
  }

  return (
    <>
      <ListPanel
        title={t('chat.title')}
        tools={<AppTools id={app} />}
        action={{ label: t('chat.new'), icon: 'message', keys: ['Alt', 'N'], onSelect: fresh }}
      >
        <div className={styles.search}>
          <SearchField label={t('chat.search')} value={search} onSearch={setSearch} />
        </div>
        {chats
          .filter(({ title }) => title.toLowerCase().includes(words))
          .map((one) => (
            <PanelCard
              key={one.id}
              title={one.title}
              second={
                one.id === helperChat
                  ? t('helper.title')
                  : t('chat.messages', { count: one.messages.length })
              }
              link={<Link to="/a/$app/chat/$chat" params={{ app, chat: one.id }} />}
            />
          ))}
      </ListPanel>
      <BarStage
        title={chat?.title ?? t('chat.new')}
        bar={
          <>
            <h1 className={styles.title}>{chat?.title ?? t('chat.new')}</h1>
            {chat && (
              <Menu
                trigger={
                  <IconButton
                    icon="more-horizontal"
                    label={t('ui.actionsFor', { name: chat.title })}
                  />
                }
                groups={[
                  {
                    entries: [
                      {
                        label: t('chat.rename'),
                        icon: 'pencil',
                        onSelect: () => {
                          setRenaming(true)
                        },
                      },
                    ],
                  },
                  {
                    entries: [
                      {
                        label: t('machines.delete'),
                        icon: 'trash',
                        destructive: true,
                        onSelect: () => {
                          fresh()
                          toast.done(t('chat.deleted', { name: chat.title }), {
                            undo: deleteChat(chat.id),
                          })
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
        <div className={styles.chat}>
          {chat ? (
            <Conversation key={chat.id} messages={chat.messages} />
          ) : (
            <div className={styles.empty}>
              <p>{t('chat.empty')}</p>
            </div>
          )}
          <Composer
            label={t('chat.message')}
            placeholder={t('chat.placeholder')}
            sendLabel={t('chat.send')}
            onSend={send}
            {...(chat?.messages.at(-1)?.writing && {
              stop: {
                label: t('chat.stop'),
                onStop: () => {
                  stopWriting(chat.id)
                },
              },
            })}
            end={
              <Menu
                side="top"
                trigger={
                  <Button look="quiet" size="small">
                    {t(`chat.models.${model}`)}
                  </Button>
                }
                groups={[
                  {
                    label: t('chat.model'),
                    entries: models.map((value) => ({
                      label: t(`chat.models.${value}`),
                      disabled: value === model,
                      onSelect: () => {
                        setModel(value)
                      },
                    })),
                  },
                ]}
              />
            }
          />
        </div>
      </BarStage>
      {renaming && chat && (
        <RenameDialog
          chat={chat}
          onClose={() => {
            setRenaming(false)
          }}
        />
      )}
    </>
  )
}
