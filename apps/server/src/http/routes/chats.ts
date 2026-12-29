import {
  chat,
  chatChange,
  chatSummary,
  newChat,
  newMessage,
  type AnswerNews,
} from '@let-there-be/shared'
import { z } from 'zod'
import type { Chats } from '../../core/chats.ts'
import { Problem } from '../../problem.ts'
import { addRoute, type Routes } from '../route.ts'
import { addStream } from '../stream.ts'
import { nothing } from './session.ts'

const ofApp = z.strictObject({ id: z.string().max(64) })
const params = z.strictObject({ id: z.uuid() })
/** A long question with a pasted file. In bytes, and some letters take three. */
const bodyLimit = 2 * 1024 * 1024
/** Faster than anybody reads, slower than some models write. */
const gatherMs = 40

/**
 * Conversations with a model (docs/services/ollama.md). None of it stands in the activity log: what
 * people write is nobody's business.
 */
export function chatRoutes(routes: Routes, chats: Chats): void {
  addRoute(routes, {
    method: 'GET',
    path: '/api/apps/:id/chats',
    access: 'person',
    params: ofApp,
    query: z.strictObject({
      search: z.string().max(200).optional(),
      count: z.coerce.number().int().min(1).max(5000).default(100),
    }),
    reply: z.strictObject({ chats: z.array(chatSummary), more: z.boolean() }),
    handle: ({ viewer, params: { id }, query }) => chats.list(viewer, id, query),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/apps/:id/chats',
    log: false,
    access: 'person',
    bodyLimit,
    params: ofApp,
    body: newChat,
    reply: z.strictObject({ id: z.string() }),
    handle: ({ viewer, params: { id }, body }) => ({ id: chats.begin(viewer, id, body) }),
  })
  addRoute(routes, {
    method: 'GET',
    path: '/api/chats/:id',
    access: 'person',
    params,
    reply: chat,
    handle: ({ viewer, params: { id } }) => chats.open(viewer, id),
  })
  addRoute(routes, {
    method: 'PATCH',
    path: '/api/chats/:id',
    log: false,
    access: 'person',
    params,
    body: chatChange,
    reply: nothing,
    handle: ({ viewer, params: { id }, body }) => {
      chats.change(viewer, id, body)
      return {}
    },
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/chats/:id',
    log: false,
    access: 'person',
    params,
    reply: nothing,
    handle: async ({ viewer, params: { id } }) => {
      await chats.remove(viewer, id)
      return {}
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/chats/:id/restore',
    log: false,
    access: 'person',
    params,
    reply: nothing,
    handle: ({ viewer, params: { id } }) => {
      chats.restore(viewer, id)
      return {}
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/chats/:id/messages',
    log: false,
    access: 'person',
    bodyLimit,
    params,
    body: newMessage,
    reply: nothing,
    handle: ({ viewer, params: { id }, body }) => {
      chats.ask(viewer, id, body)
      return {}
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/chats/:id/stop',
    log: false,
    access: 'person',
    params,
    reply: nothing,
    handle: async ({ viewer, params: { id } }) => {
      await chats.stop(viewer, id)
      return {}
    },
  })

  addStream<AnswerNews>(
    routes,
    '/api/chats/:id/live',
    ({ send, stillHere, end, onClose }, request, viewer) => {
      const { data: { id } = {} } = params.safeParse(request.params)
      if (id === undefined) throw new Problem('invalid', { detail: 'id' })
      let more = { thinking: '', text: '' }
      let timer: NodeJS.Timeout | undefined
      const pass = () => {
        clearTimeout(timer)
        timer = undefined
        if (!more.thinking && !more.text) return
        // Somebody may have been signed out while it writes.
        if (stillHere()) send({ type: 'more', ...more })
        more = { thinking: '', text: '' }
      }
      const unfollow = chats.follow(viewer, id, (news) => {
        if (news.type === 'more') {
          more = { thinking: more.thinking + news.thinking, text: more.text + news.text }
          timer ??= setTimeout(pass, gatherMs)
          return
        }
        pass()
        send(news)
        if (news.type === 'end') end()
      })
      onClose(() => {
        unfollow?.()
        clearTimeout(timer)
      })
      if (!unfollow) {
        send({ type: 'end' })
        end()
      }
    },
  )
}
