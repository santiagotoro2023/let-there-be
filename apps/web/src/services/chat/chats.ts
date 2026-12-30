import type {
  AnswerNews,
  App,
  Chat,
  ChatChange,
  ChatMessage,
  ChatSummary,
  NewChat,
  NewHelperChat,
  NewMessage,
} from '@let-there-be/shared'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { call } from '../../server/api'
import { askAgain, useServer, type Asking } from '../../server/queries'
import { streamOf } from '../../server/stream'
import { toast } from '../../ui'

/** Where the chats with an app are. The helper has a list of its own. */
export const chatsOf = ({ id }: Pick<App, 'id'>): string => `/apps/${id}/chats`

/** The chats of this person in one of the lists, the newest first. */
export const useChats = (list: string, search: string, count: number) =>
  useServer<{ chats: ChatSummary[]; more: boolean }>(
    `${list}?${new URLSearchParams({ count: String(count), ...(search && { search }) }).toString()}`,
    { keep: true },
  )

export const useChat = (id: string, options?: Asking) => useServer<Chat>(`/chats/${id}`, options)

/** What is being written right now. */
export type Writing = Pick<ChatMessage, 'thinking' | 'text' | 'steps'> & {
  message: string
  isLoading: boolean
}

/** Listens while an answer is being written, and comes back if the connection is lost. */
export function useWriting({ id, isWriting }: Pick<Chat, 'id' | 'isWriting'>): Writing | undefined {
  const [now, setNow] = useState<Writing>()
  useEffect(() => {
    if (!isWriting) return
    const controller = new AbortController()
    const { signal } = controller
    /** A function, because it changes while this waits. */
    const isOver = () => signal.aborted
    const listen = async () => {
      while (!isOver()) {
        try {
          for await (const news of streamOf<AnswerNews>(`/chats/${id}/live`, signal)) {
            if (news.type === 'now') setNow(news)
            else if (news.type === 'more') {
              setNow(
                (before) =>
                  before && {
                    ...before,
                    isLoading: false,
                    thinking: before.thinking + news.thinking,
                    text: before.text + news.text,
                  },
              )
            } else {
              // What was written stays on the page until the finished answer is here.
              await askAgain(`/chats/${id}`)
              return
            }
          }
        } catch {
          // The server is gone for a moment, or the chat is. The page says so itself.
        }
        await new Promise((done) => setTimeout(done, 1000))
        await askAgain(`/chats/${id}`)
      }
    }
    void listen()
    return () => {
      controller.abort()
      setNow(undefined)
    }
  }, [id, isWriting])
  return now
}

/** Everything that can be done with chats. Each gives back whether it worked. */
export function useChatActions(list: string) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  return {
    begin: async (body: NewChat | NewHelperChat, then: (id: string) => void) =>
      attempt(t('chat.notSent'), async () => {
        const { id } = await call<{ id: string }>('POST', list, body)
        void askAgain(list)
        then(id)
      }),
    ask: (id: string, body: NewMessage) =>
      attempt(t('chat.notSent'), async () => {
        await call('POST', `/chats/${id}/messages`, body)
        await askAgain(`/chats/${id}`, list)
      }),
    stop: (id: string) =>
      attempt(t('chat.notStopped'), async () => {
        await call('POST', `/chats/${id}/stop`)
        await askAgain(`/chats/${id}`, list)
      }),
    change: (id: string, body: ChatChange) =>
      attempt(t('chat.notChanged'), async () => {
        await call('PATCH', `/chats/${id}`, body)
        await askAgain(`/chats/${id}`, list)
      }),
    remove: ({ id, title }: Pick<Chat, 'id' | 'title'>) =>
      attempt(t('chat.notDeleted', { name: title }), async () => {
        await call('DELETE', `/chats/${id}`)
        await askAgain(list)
        toast.done(t('chat.deleted', { name: title }), {
          undo: () =>
            void attempt(t('chat.notRestored', { name: title }), async () => {
              await call('POST', `/chats/${id}/restore`)
              await askAgain(`/chats/${id}`, list)
            }),
        })
      }),
  }
}
