import type {
  App,
  Chat,
  ChatSettings,
  LanguageModel,
  LanguageModelDetails,
  NewMessage,
} from '@let-there-be/shared'
import { useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { usePlaces } from '../../app/helper/useAsking'
import { Loaded } from '../../app/Loaded'
import { NameDialog } from '../../app/NameDialog'
import { useViewer } from '../../app/session'
import { BarStage } from '../../app/shell'
import { refusal } from '../../server/api'
import { Button, Composer, EmptyState, IconButton, Menu, toast, type MenuGroups } from '../../ui'
import { chatsOf, useChat, useChatActions, useChats, useWriting } from '../chat/chats'
import styles from '../chat/chat.module.css'
import { Conversation } from '../chat/Conversation'
import { AttachButton, Pictures, usePicturesToSend } from '../chat/Pictures'
import { useRead } from '../service'
import { ChatSettingsSheet } from './ChatSettingsSheet'
import { useModels, useThinkWords } from './models'

const canWrite = ({ abilities }: LanguageModel) => abilities.includes('completion')

interface Told {
  model: string
  settings: ChatSettings
}

/** Which model answers, and whether it thinks first. One button for both. */
function ModelMenu({
  app,
  models,
  told: { model, settings },
  onChange,
}: {
  app: App
  models: readonly LanguageModel[]
  told: Told
  onChange: (next: Partial<Told>) => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const isHere = models.some(({ name }) => name === model)
  const details = useRead<LanguageModelDetails>(
    app,
    'model',
    { name: isHere ? model : '' },
    { off: !isHere },
  )
  const { think, ...rest } = settings
  const word = useThinkWords()
  const values = details.data?.thinking?.values ?? []
  const groups: MenuGroups = [
    {
      label: t('chat.model'),
      entries: models.filter(canWrite).map(({ name }) => ({
        label: name,
        chosen: name === model,
        onSelect: () => {
          onChange({ model: name })
        },
      })),
    },
    ...(values.length > 1
      ? [
          {
            label: t('chat.thinkFirst'),
            entries: [undefined, ...values].map((value) => ({
              label: word(value),
              chosen: value === think,
              onSelect: () => {
                onChange({ settings: value === undefined ? rest : { ...rest, think: value } })
              },
            })),
          },
        ]
      : []),
    {
      entries: [
        {
          label: t('chat.allModels'),
          icon: 'database',
          leads: true,
          onSelect: () =>
            void navigate({ to: '/a/$app/$', params: { app: app.id, _splat: 'models' } }),
        },
      ],
    },
  ]
  return (
    <Menu
      side="top"
      trigger={
        <Button look="quiet" size="small">
          {isHere ? model : t('chat.chooseModel')}
        </Button>
      }
      groups={groups}
    />
  )
}

/** On for this chat, until somebody switches it off. */
function WebButton({
  on,
  cannot,
  onChange,
}: {
  on: boolean
  cannot: string | undefined
  onChange: (on: boolean) => void
}) {
  const { t } = useTranslation()
  // It can still be switched off when the model has changed.
  const isStuck = cannot !== undefined && !on
  return (
    <IconButton
      icon="globe"
      look="quiet"
      label={(isStuck && cannot) || t('chat.web')}
      tip={(isStuck && cannot) || t(on ? 'chat.webOn' : 'chat.webOff')}
      aria-pressed={on}
      aria-disabled={isStuck || undefined}
      data-disabled={isStuck ? '' : undefined}
      onClick={() => {
        if (!isStuck) onChange(!on)
      }}
    />
  )
}

interface FrameProps {
  app: App
  title: string
  told: Told
  models: readonly LanguageModel[]
  onChange: (next: Partial<Told>) => Promise<boolean>
  onSend: (text: string, pictures: readonly string[]) => Promise<boolean>
  onStop?: (() => void) | undefined
  draft: string
  /** With the helper. An admin has chosen its model, for everybody and every chat. */
  isHelper?: boolean
  /** What can be done with a chat that exists. */
  groups?: MenuGroups
  children: ReactNode
}

function Frame(props: FrameProps) {
  const { app, title, told, models, onChange, onSend, onStop, draft, isHelper, groups, children } =
    props
  const { t } = useTranslation()
  const [setting, setSetting] = useState(false)
  const now = models.find(({ name }) => name === told.model)
  const isHere = now !== undefined
  const pictures = usePicturesToSend(draft)
  const cannot =
    now?.abilities.includes('vision') === true
      ? undefined
      : t('chat.cannotSee', { model: told.model })
  return (
    <BarStage
      title={title}
      bar={
        <>
          <h1 className={styles.title}>{title}</h1>
          {isHere && !isHelper && (
            <IconButton
              icon="sliders"
              label={t('chat.settings')}
              onClick={() => {
                setSetting(true)
              }}
            />
          )}
          {groups && (
            <Menu
              trigger={
                <IconButton icon="more-horizontal" label={t('ui.actionsFor', { name: title })} />
              }
              groups={groups}
            />
          )}
        </>
      }
    >
      <div className={styles.chat}>
        {children}
        <Composer
          label={t('chat.message')}
          placeholder={t('chat.placeholder')}
          sendLabel={t('chat.send')}
          draft={draft}
          disabled={!isHere && !isHelper}
          onSend={async (text) => {
            const worked = await onSend(text, pictures.ids)
            if (worked) pictures.clear()
            return worked
          }}
          {...(onStop && { stop: { label: t('chat.stop'), onStop } })}
          {...(!isHelper && {
            onFiles: (files) => {
              if (cannot) toast.failed(t('chat.notAttached'), cannot)
              else void pictures.add(files)
            },
            above: pictures.ids.length > 0 && (
              <Pictures ids={pictures.ids} onRemove={pictures.remove} />
            ),
            start: isHere && (
              <>
                <AttachButton pictures={pictures} cannot={cannot} />
                {app.actions.includes('web') && (
                  <WebButton
                    on={told.settings.web === true}
                    cannot={
                      now.abilities.includes('tools')
                        ? undefined
                        : t('chat.cannotSearch', { model: told.model })
                    }
                    onChange={(on) => {
                      void onChange({ settings: { ...told.settings, web: on } })
                    }}
                  />
                )}
              </>
            ),
            end: (
              <ModelMenu
                app={app}
                models={models}
                told={told}
                onChange={(next) => void onChange(next)}
              />
            ),
          })}
        />
      </div>
      {setting && (
        <ChatSettingsSheet
          app={app}
          model={told.model}
          settings={told.settings}
          onClose={() => {
            setSetting(false)
          }}
          onSave={(settings) => onChange({ settings })}
        />
      )}
    </BarStage>
  )
}

function OneChat({
  app,
  chat,
  models,
  onOpen,
}: {
  app: App
  chat: Chat
  models: readonly LanguageModel[]
  onOpen: (id?: string) => void
}) {
  const { t } = useTranslation()
  const { ask, stop, change, remove } = useChatActions(chatsOf(app))
  const [renaming, setRenaming] = useState(false)
  const places = usePlaces()
  const { helper } = useViewer().me
  const writing = useWriting(chat)
  const { id, kind, title, model, settings, messages, isWriting } = chat
  const isHelper = kind === 'helper'
  const isHere = isHelper ? helper !== null : models.some(({ name }) => name === model)
  const send = (body: NewMessage) => ask(id, { ...body, ...(isHelper && { places }) })
  return (
    <Frame
      app={app}
      title={title}
      told={{ model, settings }}
      models={models}
      draft={id}
      isHelper={isHelper}
      onChange={(next) => change(id, next)}
      onSend={(text, pictures) =>
        send({ text, ...(pictures.length > 0 && { pictures: [...pictures] }) })
      }
      onStop={isWriting ? () => void stop(id) : undefined}
      groups={[
        {
          entries: [
            {
              label: t('chat.rename'),
              icon: 'pencil',
              leads: true,
              onSelect: () => {
                setRenaming(true)
              },
            },
          ],
        },
        {
          entries: [
            {
              label: t('chat.delete'),
              icon: 'trash',
              destructive: true,
              onSelect: () =>
                void remove(chat).then((worked) => {
                  if (worked) onOpen()
                }),
            },
          ],
        },
      ]}
    >
      <Conversation
        chat={chat}
        messages={messages}
        writing={writing}
        onAgain={
          isWriting || !isHere
            ? undefined
            : (instead, text) => send({ instead, ...(text !== undefined && { text }) })
        }
      />
      {renaming && (
        <NameDialog
          title={t('chat.renameTitle')}
          description={t('chat.renameText')}
          confirm={t('chat.rename')}
          initial={title}
          onClose={() => {
            setRenaming(false)
          }}
          onName={(name) => change(id, { title: name.trim() })}
        />
      )}
    </Frame>
  )
}

/** Nothing is kept before the first question. */
function NewChat({
  app,
  models,
  onOpen,
}: {
  app: App
  models: readonly LanguageModel[]
  onOpen: (id?: string) => void
}) {
  const { t } = useTranslation()
  const { begin } = useChatActions(chatsOf(app))
  const last = useChats(chatsOf(app), '', 100).data?.chats[0]?.model
  const [chosen, setChosen] = useState<Partial<Told>>({})
  const able = models.filter(canWrite)
  // The one of the last chat, then one that can answer at once.
  const usual =
    able.find(({ name }) => name === last) ?? able.find(({ loaded }) => loaded) ?? able[0]
  const told = { settings: {}, model: usual?.name ?? '', ...chosen }
  const isAway = models.find(({ name }) => name === told.model)?.remote
  return (
    <Frame
      app={app}
      title={t('chat.new')}
      told={told}
      models={models}
      draft={`${app.id} new`}
      onChange={(next) => {
        setChosen({ ...chosen, ...next })
        return Promise.resolve(true)
      }}
      onSend={(text, pictures) => begin({ ...told, text, pictures: [...pictures] }, onOpen)}
    >
      <div className={styles.empty}>
        <p>{isAway ? t('chat.goesAway', { where: isAway }) : t('chat.empty')}</p>
      </div>
    </Frame>
  )
}

function Existing(props: { app: App; id: string; onOpen: (id?: string) => void }) {
  const { app, id, onOpen } = props
  const { t } = useTranslation()
  const chat = useChat(id)
  const models = useModels(app)
  if (chat.data) {
    // Without Ollama the chats are still there to read.
    return <OneChat app={app} chat={chat.data} models={models.data?.models ?? []} onOpen={onOpen} />
  }
  return (
    <BarStage title={t('chat.title')} bar={<h1 className={styles.title}>{t('chat.title')}</h1>}>
      <div className={styles.chat}>
        {refusal(chat.error)?.code === 'not_found' ? (
          <EmptyState
            title={t('chat.gone')}
            text={t('chat.goneText')}
            action={
              <Button
                onClick={() => {
                  onOpen()
                }}
              >
                {t('chat.new')}
              </Button>
            }
          />
        ) : (
          <Loaded from={chat}>{() => null}</Loaded>
        )}
      </div>
    </BarStage>
  )
}

function Start({ app, onOpen }: { app: App; onOpen: (id?: string) => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const models = useModels(app)
  const all = models.data?.models
  if (all?.some(canWrite)) return <NewChat app={app} models={all} onOpen={onOpen} />
  const mayDownload = app.actions.includes('model.download')
  return (
    <BarStage title={t('chat.new')} bar={<h1 className={styles.title}>{t('chat.new')}</h1>}>
      <div className={styles.chat}>
        <Loaded from={models}>
          {() => (
            <EmptyState
              title={t('models.none')}
              text={t(mayDownload ? 'models.noneText' : 'chat.noModelText')}
              action={
                mayDownload && (
                  <Button
                    look="primary"
                    onClick={() =>
                      void navigate({ to: '/a/$app/$', params: { app: app.id, _splat: 'models' } })
                    }
                  >
                    {t('models.title')}
                  </Button>
                )
              }
            />
          )}
        </Loaded>
      </div>
    </BarStage>
  )
}

/** Chats with a local model. Laid out as reference/01. */
export function ChatPage({
  app,
  id,
  onOpen,
}: {
  app: App
  id: string | undefined
  onOpen: (id?: string) => void
}) {
  return id ? (
    <Existing key={id} app={app} id={id} onOpen={onOpen} />
  ) : (
    <Start app={app} onOpen={onOpen} />
  )
}
