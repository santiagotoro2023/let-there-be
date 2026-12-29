import { randomUUIDv7 } from 'node:crypto'
import type {
  AnswerNews,
  Chat,
  ChatChange,
  ChatMessage,
  ChatSummary,
  NewChat,
  NewMessage,
} from '@let-there-be/shared'
import { and, asc, desc, eq, gte, isNotNull, isNull, lt, sql, type SQL } from 'drizzle-orm'
import { chatMessages, chats } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import type { Talk } from '../connectors/contract.ts'
import type { Apps } from './apps.ts'
import type { Core } from './core.ts'
import { publish } from './events.ts'
import { may, seesApp } from './rights.ts'
import type { Viewer } from './sessions.ts'

type Row = typeof chats.$inferSelect
type Listener = (news: AnswerNews) => void

/** An answer that is being written right now. It goes on without a browser. */
interface Writing {
  message: string
  userId: string
  isLoading: boolean
  thinking: string
  text: string
  controller: AbortController
  listeners: Set<Listener>
  /** Kept until the database is closed. */
  done: Promise<void>
}

/** How often what it has written so far is saved, in case the power goes. */
const saveMs = 2000
/** A model that has lost its way writes until somebody stops it. */
const mostWritten = 1_000_000
/** Each of them keeps a graphics card busy. */
const mostAtOnce = 4
const titleLength = 60
/** Around the words that somebody looked for. */
const around = 40

/** The reason for which an answer is broken off, if it was not the person. */
const shutdown = Symbol('shutdown')
const tooLong = Symbol('too long')

/** Without capitals and accents: "Äpfel" is found with "apfel". */
const fold = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('en')

/** The first line, and not in the middle of a word. */
export function titleOf(text: string): string {
  const [line = ''] = text.trim().split('\n', 1)
  const words = line.replace(/\s+/g, ' ').trim()
  if (words.length <= titleLength) return words
  const cut = words.slice(0, titleLength)
  const space = cut.lastIndexOf(' ')
  return `${(space > titleLength / 2 ? cut.slice(0, space) : cut).trimEnd()}…`
}

/** Where it stands in the text, with the words around it. */
function excerpt(text: string, words: string): string | null {
  const flat = text.replace(/\s+/g, ' ')
  const at = fold(flat).indexOf(words)
  if (at < 0) return null
  const [from, to] = [Math.max(0, at - around), at + words.length + around]
  return `${from > 0 ? '…' : ''}${flat.slice(from, to).trim()}${to < flat.length ? '…' : ''}`
}

/** Conversations with models. Nobody but the person who had them sees them, admins neither. */
export class Chats {
  readonly #core: Core
  readonly #apps: Apps
  /** By the ID of the chat. */
  readonly #writing = new Map<string, Writing>()
  #isOver = false

  constructor(core: Core, apps: Apps) {
    this.#core = core
    this.#apps = apps
    core.db.$client.function('fold', { deterministic: true }, (text) =>
      typeof text === 'string' ? fold(text) : null,
    )
    // The power went, or it was killed. What was saved until then is still there.
    core.db
      .update(chatMessages)
      .set({ state: 'failed', problem: { code: 'unreachable', detail: 'restarted' } })
      .where(eq(chatMessages.state, 'writing'))
      .run()
  }

  /** The newest first. `more` if there are older ones. */
  list(
    viewer: Viewer,
    app: string,
    { search = '', count }: { search?: string | undefined; count: number },
  ): { chats: ChatSummary[]; more: boolean } {
    if (!seesApp(viewer.rights, app)) throw new Problem('not_found')
    if (viewer.viewingAs) return { chats: [], more: false }
    const words = fold(search.trim().replace(/\s+/g, ' '))
    const { db } = this.#core
    const isIn = (column: SQL) => sql`instr(fold(${column}), ${words}) > 0`
    /** The first message that has them. Names in full: Drizzle leaves the table out otherwise. */
    const text = sql<string | null>`(select m.text from chat_messages m
      where m.chat_id = chats.id and ${isIn(sql`m.text`)} order by m.place limit 1)`
    const rows = db
      .select({ chat: chats, text: words ? text : sql<null>`null` })
      .from(chats)
      .where(
        and(
          eq(chats.userId, viewer.user.id),
          eq(chats.app, app),
          isNull(chats.deletedAt),
          words ? sql`(${isIn(sql`chats.title`)} or ${text} is not null)` : undefined,
        ),
      )
      .orderBy(desc(chats.changedAt), desc(chats.id))
      .limit(count + 1)
      .all()
    return {
      chats: rows.slice(0, count).map(({ chat: { id, title, model, changedAt }, text: found }) => ({
        ...{ id, title, model, changedAt, isWriting: this.#writing.has(id) },
        found: found === null ? null : excerpt(found, words),
      })),
      more: rows.length > count,
    }
  }

  open(viewer: Viewer, id: string): Chat {
    const row = this.#own(viewer, id)
    const { app, title, model, changedAt, settings } = row
    const now = this.#writing.get(id)
    const messages = this.#messagesOf(id).map((message): ChatMessage => {
      const { role, model: by, at, state, problem, facts } = message
      // The database is up to two seconds behind.
      const { text, thinking } = now?.message === message.id ? now : message
      return { ...{ id: message.id, role, text, thinking }, model: by, at, state, problem, facts }
    })
    return { ...{ id, app, title, model, changedAt, settings, messages }, isWriting: !!now }
  }

  begin(viewer: Viewer, app: string, { model, text, settings = {} }: NewChat): string {
    this.#mayAsk(viewer, app, model)
    const { db } = this.#core
    const id = randomUUIDv7()
    const at = this.#now()
    const row = {
      ...{ id, userId: viewer.user.id, app, title: titleOf(text), model, settings },
      ...{ createdAt: at, changedAt: at, deletedAt: null },
    }
    db.insert(chats).values(row).run()
    this.#say(id, text)
    this.#answer(row)
    return id
  }

  /** Asks further, or asks an earlier question again. */
  ask(viewer: Viewer, id: string, { text, instead, model: other }: NewMessage): void {
    const row = this.#own(viewer, id)
    const model = other ?? row.model
    this.#mayAsk(viewer, row.app, model)
    if (this.#writing.has(id)) throw new Problem('conflict', { detail: 'writing' })
    const { db } = this.#core
    if (instead !== undefined) {
      const old = this.#messagesOf(id).find((message) => message.id === instead)
      if (old?.role !== 'user') throw new Problem('not_found')
      // The question keeps its ID if it stays the same, so that nothing jumps on the page.
      const isSame = text === undefined || text === old.text
      const after = isSame ? old.place + 1 : old.place
      db.delete(chatMessages)
        .where(and(eq(chatMessages.chatId, id), gte(chatMessages.place, after)))
        .run()
      if (!isSame) this.#say(id, text)
    } else if (text !== undefined) this.#say(id, text)
    db.update(chats).set({ model, changedAt: this.#now() }).where(eq(chats.id, id)).run()
    this.#answer({ ...row, model })
  }

  async stop(viewer: Viewer, id: string): Promise<void> {
    this.#own(viewer, id)
    await this.#end(id)
  }

  change(viewer: Viewer, id: string, { title, model, settings }: ChatChange): void {
    const row = this.#own(viewer, id)
    if (model !== undefined) this.#mayAsk(viewer, row.app, model)
    // Neither a new name nor another model makes it a newer conversation.
    this.#core.db
      .update(chats)
      .set({ ...(title && { title }), ...(model && { model }), ...(settings && { settings }) })
      .where(eq(chats.id, id))
      .run()
    this.#tell(row)
  }

  /** It can be taken back until the next night. */
  async remove(viewer: Viewer, id: string): Promise<void> {
    const row = this.#own(viewer, id)
    await this.#end(id)
    this.#core.db.update(chats).set({ deletedAt: this.#now() }).where(eq(chats.id, id)).run()
    this.#tell(row)
  }

  restore(viewer: Viewer, id: string): void {
    const row = this.#own(viewer, id, true)
    this.#core.db.update(chats).set({ deletedAt: null }).where(eq(chats.id, id)).run()
    this.#tell(row)
  }

  /**
   * Says what is written from now on, beginning with everything so far.
   * @returns How to stop listening. Undefined if nothing is being written.
   */
  follow(viewer: Viewer, id: string, listener: Listener): (() => void) | undefined {
    this.#own(viewer, id)
    const now = this.#writing.get(id)
    if (!now) return undefined
    const { message, isLoading, thinking, text, listeners } = now
    listener({ type: 'now', message, isLoading, thinking, text })
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  /** What is written so far stays. */
  async close(): Promise<void> {
    this.#isOver = true
    const all = [...this.#writing.values()]
    for (const { controller } of all) controller.abort(shutdown)
    await Promise.all(all.map(({ done }) => done))
  }

  #now(): string {
    return this.#core.now().toISOString()
  }

  /** Whoever looks through the eyes of somebody else does not see what they wrote. */
  #own({ user, rights, viewingAs }: Viewer, id: string, deleted = false): Row {
    const row = viewingAs
      ? undefined
      : this.#core.db
          .select()
          .from(chats)
          .where(
            and(
              eq(chats.id, id),
              eq(chats.userId, user.id),
              deleted ? isNotNull(chats.deletedAt) : isNull(chats.deletedAt),
            ),
          )
          .get()
    if (!row || !seesApp(rights, row.app)) throw new Problem('not_found')
    return row
  }

  #messagesOf(id: string) {
    return this.#core.db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.chatId, id))
      .orderBy(asc(chatMessages.place))
      .all()
  }

  #talkOf(app: string) {
    const reached = this.#apps.reach(app)
    const talk: Talk<unknown> | undefined = reached?.connector.talk
    return reached && talk ? { talk, context: reached.context } : undefined
  }

  #mayAsk({ rights, user }: Viewer, app: string, model: string): void {
    const found = seesApp(rights, app) ? this.#talkOf(app) : undefined
    if (!found) throw new Problem('not_found')
    const { area, object } = found.talk
    if (!may(rights, { app, area, need: 'use', objects: [object(model)] })) {
      throw new Problem('forbidden')
    }
    const own = [...this.#writing.values()].filter(({ userId }) => userId === user.id)
    if (own.length >= mostAtOnce) throw new Problem('conflict', { detail: 'answers' })
  }

  #add(chatId: string, message: Partial<ChatMessage> & Pick<ChatMessage, 'role' | 'state'>) {
    const { db } = this.#core
    const last = db
      .select({ place: chatMessages.place })
      .from(chatMessages)
      .where(eq(chatMessages.chatId, chatId))
      .orderBy(desc(chatMessages.place))
      .get()
    const id = randomUUIDv7()
    const place = (last?.place ?? -1) + 1
    db.insert(chatMessages)
      .values({ text: '', ...message, id, chatId, place, at: this.#now() })
      .run()
    return id
  }

  #say(chatId: string, text: string): void {
    this.#add(chatId, { role: 'user', text, state: 'done' })
  }

  /** Begins to write. Whoever has asked does not wait for it. */
  #answer(chat: Row): void {
    if (this.#isOver) throw new Problem('internal')
    const before = this.#messagesOf(chat.id)
      // An answer that never came would only confuse it.
      .filter(({ text }) => text !== '')
      .map(({ role, text }) => ({ role, text }))
    const message = this.#add(chat.id, { role: 'assistant', state: 'writing', model: chat.model })
    const { promise: done, resolve: finish } = Promise.withResolvers<undefined>()
    const writing: Writing = {
      ...{ message, userId: chat.userId, isLoading: false, thinking: '', text: '', done },
      ...{ controller: new AbortController(), listeners: new Set() },
    }
    this.#writing.set(chat.id, writing)
    this.#tell(chat)
    void this.#write(chat, writing, before).finally(() => {
      finish(undefined)
    })
  }

  async #write(
    chat: Row,
    writing: Writing,
    messages: Pick<ChatMessage, 'role' | 'text'>[],
  ): Promise<void> {
    const { signal } = writing.controller
    const { db, log } = this.#core
    const save = (end: Partial<Pick<ChatMessage, 'state' | 'problem' | 'facts'>> = {}) => {
      const { text, thinking, message } = writing
      db.update(chatMessages)
        .set({ text, thinking, ...end })
        .where(eq(chatMessages.id, message))
        .run()
    }
    const say = (news: AnswerNews) => {
      for (const listener of writing.listeners) listener(news)
    }
    const saving = setInterval(save, saveMs)
    let end: Pick<ChatMessage, 'state' | 'problem' | 'facts'>
    try {
      const found = this.#talkOf(chat.app)
      if (!found) throw new Problem('not_found')
      const { model, settings } = chat
      let facts: ChatMessage['facts'] = null
      for await (const piece of found.talk.answer(found.context(signal), {
        ...{ model, messages, settings },
      })) {
        if ('facts' in piece) {
          facts = piece.facts
          continue
        }
        if ('loading' in piece) {
          const { message, thinking, text } = writing
          writing.isLoading = true
          say({ type: 'now', message, isLoading: true, thinking, text })
          continue
        }
        const { thinking = '', text = '' } = { ...piece } as Partial<Record<string, string>>
        writing.isLoading = false
        writing.thinking += thinking
        writing.text += text
        say({ type: 'more', thinking, text })
        if (writing.text.length + writing.thinking.length > mostWritten) {
          writing.controller.abort(tooLong)
        }
      }
      signal.throwIfAborted()
      end = { state: 'done', problem: null, facts }
    } catch (error) {
      end = { state: 'failed', problem: null, facts: null }
      if (signal.aborted && signal.reason !== shutdown) end.state = 'stopped'
      else if (signal.aborted) end.problem = { code: 'unreachable', detail: 'restarted' }
      else if (error instanceof Problem) {
        const { code, detail } = error.body
        end.problem = { code, ...(detail && { detail }) }
      } else {
        log.error({ err: error }, 'an answer could not be written')
        end.problem = { code: 'internal' }
      }
    }
    clearInterval(saving)
    try {
      save(end)
    } catch (error) {
      log.error({ err: error }, 'an answer could not be saved')
    }
    this.#writing.delete(chat.id)
    say({ type: 'end' })
    this.#tell(chat)
  }

  /** Stops what is being written, and waits until it is saved. */
  async #end(id: string): Promise<void> {
    const now = this.#writing.get(id)
    now?.controller.abort()
    await now?.done
  }

  /** Their other pages and devices follow. */
  #tell({ id, app, userId }: Row): void {
    publish(
      this.#core,
      [`/apps/${app}/chats`, `/chats/${id}`],
      ({ user, viewingAs }) => user.id === userId && !viewingAs,
    )
  }
}

/** Those that nobody wanted back. */
export function tidyChats({ db }: Core, before: string): void {
  db.delete(chats).where(lt(chats.deletedAt, before)).run()
}
