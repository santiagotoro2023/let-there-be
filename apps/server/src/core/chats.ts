import { randomUUIDv7 } from 'node:crypto'
import type {
  AnswerFacts,
  AnswerNews,
  Chat,
  ChatChange,
  ChatMessage,
  ChatStep,
  ChatSummary,
  HelperQuestion,
  HelperTry,
  NewChat,
  NewHelperChat,
  NewMessage,
  Proposal,
} from '@let-there-be/shared'
import { and, asc, desc, eq, gte, isNotNull, isNull, lt, ne, or, sql, type SQL } from 'drizzle-orm'
import { chatMessages, chats } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import type { Said, Talk, ToolCall } from '../connectors/contract.ts'
import type { Apps } from './apps.ts'
import type { Core } from './core.ts'
import { publish } from './events.ts'
import { helperFor, type Helper } from './helper.ts'
import { may, seesApp, mayWithSome } from './rights.ts'
import { administrates, type Viewer } from './sessions.ts'
import { foreign, type Tools } from './toolbox.ts'
import { ownUploads, pictureForModel } from './uploads.ts'
import { WebTools, webIntroduction } from './web.ts'

type Row = typeof chats.$inferSelect
type Listener = (news: AnswerNews) => void

/** An answer that is being written right now. It goes on without a browser. */
interface Writing {
  message: string
  userId: string
  isLoading: boolean
  thinking: string
  text: string
  steps: ChatStep[]
  controller: AbortController
  listeners: Set<Listener>
  isTrial: boolean
  /** Kept until the database is closed. */
  done: Promise<void>
}

/** How often what it has written so far is saved, in case the power goes. */
const saveMs = 2000
/** A model that has lost its way writes until somebody stops it. */
const mostWritten = 1_000_000
/** Each of them keeps a graphics card busy. */
const mostAtOnce = 4
/** So often the helper may use tools for one question. Then it has to answer with what it knows. */
const mostTurns = 8
const webMs = 30_000
/** Whoever loads the page again is back by then. */
const goneMs = 5000
const endOfThoughts = '</think>'
const titleLength = 60
/** Around the words that somebody looked for. */
const around = 40

/** The reason for which an answer is broken off, if it was not the person. */
const shutdown = Symbol('shutdown')
const tooLong = Symbol('too long')

/** What a model needs that may use tools, for one question. */
interface Help {
  introduction: string
  toolbox: Tools
  /** What it is told about the page, as if it had looked there. */
  page: string | undefined
  /** Without them it is as the chat has it. */
  context?: number
  think?: boolean | string | null
}

const nothingYet: AnswerFacts = {
  ...{ tokens: 0, writingMs: 0, read: 0, readingMs: 0, loadingMs: 0, isCut: false },
}
/** Of several turns. What it read counts again each time, because it did. */
const together = (one: AnswerFacts, two: AnswerFacts): AnswerFacts => ({
  tokens: one.tokens + two.tokens,
  writingMs: one.writingMs + two.writingMs,
  read: one.read + two.read,
  readingMs: one.readingMs + two.readingMs,
  loadingMs: one.loadingMs + two.loadingMs,
  isCut: two.isCut,
})

const fates: Record<Proposal['state'], string> = {
  open: 'They have not decided yet.',
  running: 'They said yes. It is being done.',
  done: 'They said yes. It is done.',
  failed: 'They said yes, but it did not work.',
  cancelled: 'They said no.',
}

type Told = Pick<ChatMessage, 'role' | 'text' | 'steps' | 'pictures'>

/** Without capitals and accents: "Äpfel" is found with "apfel". */
const fold = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('en')

const soFar = ({ message, isLoading, thinking, text, steps }: Writing): AnswerNews => ({
  ...{ type: 'now', message, isLoading, thinking, text, steps },
})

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
  readonly #helper: Helper
  /** By the ID of the chat. */
  readonly #writing = new Map<string, Writing>()
  #isOver = false

  constructor(core: Core, apps: Apps, helper: Helper) {
    this.#core = core
    this.#apps = apps
    this.#helper = helper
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

  /**
   * The newest first. `more` if there are older ones.
   * @param app Without it, those with the helper, wherever its model ran.
   */
  list(
    viewer: Viewer,
    app: string | undefined,
    { search = '', count }: { search?: string | undefined; count: number },
  ): { chats: ChatSummary[]; more: boolean } {
    if (app !== undefined && !seesApp(viewer.rights, app)) throw new Problem('not_found')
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
          app === undefined
            ? eq(chats.kind, 'helper')
            : and(eq(chats.app, app), ne(chats.kind, 'trial')),
          isNull(chats.deletedAt),
          words ? sql`(${isIn(sql`chats.title`)} or ${text} is not null)` : undefined,
        ),
      )
      .orderBy(desc(chats.changedAt), desc(chats.id))
      .limit(count + 1)
      .all()
    return {
      chats: rows
        .slice(0, count)
        .map(({ chat: { id, app: where, kind, title, model, changedAt }, text: found }) => ({
          ...{ id, app: where, kind, title, model, changedAt, isWriting: this.#writing.has(id) },
          found: found === null ? null : excerpt(found, words),
        })),
      more: rows.length > count,
    }
  }

  open(viewer: Viewer, id: string): Chat {
    const row = this.#own(viewer, id)
    const { app, kind, title, model, changedAt, settings } = row
    const now = this.#writing.get(id)
    const messages = this.#messagesOf(id).map((message): ChatMessage => {
      const { role, model: by, at, state, problem, facts } = message
      // The database is up to two seconds behind.
      const { text, thinking, steps } = now?.message === message.id ? now : message
      return {
        ...{ id: message.id, role, text, thinking, steps, pictures: message.pictures },
        model: by,
        at,
        state,
        problem,
        facts,
      }
    })
    return { ...{ id, app, kind, title, model, changedAt, settings, messages }, isWriting: !!now }
  }

  begin(
    viewer: Viewer,
    app: string,
    { model, text, pictures = [], settings = {} }: NewChat,
  ): string {
    this.#mayAsk(viewer, app, model)
    this.#mayShow(viewer, pictures)
    const help = this.#webFor(viewer, app, settings, [text])
    return this.#begin(viewer, { kind: 'chat', app, model, settings }, { text, pictures }, help)
  }

  /** With the helper. An admin has chosen which model that is, and for whom. */
  beginHelp(viewer: Viewer, { text, ...question }: NewHelperChat): string {
    const { app, model } = this.#helperOf(viewer)
    const help = this.#helpFor(viewer, question)
    return this.#begin(viewer, { kind: 'helper', app, model, settings: {} }, { text }, help)
  }

  /** The same with a model that is not chosen yet. */
  beginTrial(viewer: Viewer, { app, model, context, think, text }: HelperTry): string {
    this.#mayWriteMore(viewer)
    const help = { ...this.#helpFor(viewer, {}), context, think }
    return this.#begin(viewer, { kind: 'trial', app, model, settings: {} }, { text }, help)
  }

  #begin(
    viewer: Viewer,
    { kind, app, model, settings }: Pick<Row, 'kind' | 'app' | 'model' | 'settings'>,
    asked: { text: string; pictures?: readonly string[] },
    help?: Help,
  ): string {
    const { db } = this.#core
    const id = randomUUIDv7()
    const at = this.#now()
    const row = {
      ...{ id, userId: viewer.user.id, app, kind, title: titleOf(asked.text), model, settings },
      ...{ createdAt: at, changedAt: at, deletedAt: null },
    }
    db.insert(chats).values(row).run()
    this.#say(id, asked)
    this.#answer(row, help)
    return id
  }

  /** Asks further, or asks an earlier question again. */
  ask(viewer: Viewer, id: string, message: NewMessage): void {
    const { text, instead, model: other, pictures = [], ...question } = message
    const row = this.#own(viewer, id)
    // The helper always is the one that is chosen now.
    const isHelp = row.kind !== 'chat'
    const { app, model } = isHelp
      ? this.#helperOf(viewer)
      : { app: row.app, model: other ?? row.model }
    if (!isHelp) this.#mayAsk(viewer, app, model)
    if (isHelp && pictures.length > 0) throw new Problem('invalid')
    this.#mayShow(viewer, pictures)
    const help = isHelp ? this.#helpFor(viewer, question) : undefined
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
      if (!isSame) this.#say(id, { text, pictures: old.pictures })
    } else if (text !== undefined) this.#say(id, { text, pictures })
    db.update(chats).set({ app, model, changedAt: this.#now() }).where(eq(chats.id, id)).run()
    const said = this.#messagesOf(id).flatMap(({ role, text: own }) => (role === 'user' ? own : []))
    const web = isHelp ? undefined : this.#webFor(viewer, app, row.settings, said)
    this.#answer({ ...row, app, model }, help ?? web)
  }

  /** Nothing, unless it is switched on for the chat, there is a way to do it, and they may. */
  #webFor(
    { rights }: Viewer,
    app: string,
    settings: Row['settings'],
    said: readonly string[],
  ): Help | undefined {
    const found = this.#talkOf(app)
    const web = found?.talk.web
    if (!settings.web || !web) return undefined
    if (!mayWithSome(rights, { app, area: web.area, need: 'use' })) return undefined
    const context = () => found.context(AbortSignal.timeout(webMs))
    const toolbox = new WebTools(
      {
        search: (query) => web.search(context(), query),
        open: (url) => web.open(context(), url),
      },
      said,
    )
    return { introduction: webIntroduction(this.#core.now()), toolbox, page: undefined }
  }

  async stop(viewer: Viewer, id: string): Promise<void> {
    this.#own(viewer, id)
    await this.#end(id)
  }

  /** Something the helper would do, if it may still be decided. */
  proposalOf(viewer: Viewer, id: string, step: string): Proposal & { by: string } {
    this.#own(viewer, id)
    for (const { steps, model } of this.#messagesOf(id)) {
      const found = steps.find((one) => one.id === step)
      if (found?.type === 'proposal') return { ...found, by: model ?? '' }
    }
    throw new Problem('not_found')
  }

  /**
   * Somebody has decided. Whether they may do it was checked before.
   * @param run Without it they said no.
   */
  async decide(
    viewer: Viewer,
    { id, step }: { id: string; step: string },
    run?: () => Promise<{ task?: string }>,
  ): Promise<void> {
    const row = this.#own(viewer, id)
    const { state } = this.proposalOf(viewer, id, step)
    // While it still writes, more may come that belongs to it.
    if (this.#writing.has(id)) throw new Problem('conflict', { detail: 'writing' })
    if (state !== 'open' && state !== 'failed') throw new Problem('conflict')
    const mark = (change: Partial<Proposal>) => {
      for (const { id: message, steps } of this.#messagesOf(id)) {
        if (!steps.some((one) => one.id === step)) continue
        const next = steps.map((one) =>
          one.id === step && one.type === 'proposal' ? { ...one, ...change } : one,
        )
        this.#core.db
          .update(chatMessages)
          .set({ steps: next })
          .where(eq(chatMessages.id, message))
          .run()
      }
      this.#tell(row)
    }
    if (!run) {
      mark({ state: 'cancelled' })
      return
    }
    mark({ state: 'running', problem: null })
    try {
      const { task = null } = await run()
      mark({ state: 'done', task })
    } catch (error) {
      const { code, detail } = error instanceof Problem ? error.body : { code: 'internal' as const }
      mark({ state: 'failed', problem: { code, ...(detail && { detail }) } })
      throw error
    }
  }

  change(viewer: Viewer, id: string, { title, model, settings }: ChatChange): void {
    const row = this.#own(viewer, id)
    // Which model helps is not chosen in a chat.
    if (row.kind !== 'chat' && model !== undefined) throw new Problem('forbidden')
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
    const { listeners } = now
    listener(soFar(now))
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
      // A trial stands in no list. If nobody looks any more, it would only keep the machine busy.
      if (listeners.size > 0 || !now.isTrial) return
      setTimeout(() => {
        if (listeners.size === 0) now.controller.abort()
      }, goneMs).unref()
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
    // The helper is also there for people who do not see the app that its model runs in.
    if (!row || (row.kind === 'chat' && !seesApp(rights, row.app))) throw new Problem('not_found')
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

  #helperOf(viewer: Viewer): { app: string; model: string } {
    const found = helperFor(this.#core, viewer)
    if (!found) throw new Problem('not_found', { detail: 'no_helper' })
    this.#mayWriteMore(viewer)
    return found
  }

  #helpFor(viewer: Viewer, question: HelperQuestion): Help {
    const { page, ...rest } = this.#helper.prepare(viewer, question)
    return {
      ...{ ...rest, ...this.#helper.running },
      page: page && foreign(`the page "${page.name}" (${page.path})`, page.facts),
    }
  }

  #mayAsk(viewer: Viewer, app: string, model: string): void {
    const { rights } = viewer
    const found = seesApp(rights, app) ? this.#talkOf(app) : undefined
    if (!found) throw new Problem('not_found')
    const { area, object } = found.talk
    if (!may(rights, { app, area, need: 'use', objects: [object(model)] })) {
      throw new Problem('forbidden')
    }
    this.#mayWriteMore(viewer)
  }

  /** Only what is their own, and was brought for this. */
  #mayShow(viewer: Viewer, pictures: readonly string[]): void {
    if (pictures.length === 0) return
    const own = new Set(ownUploads(this.#core, viewer, 'chat'))
    if (!pictures.every((id) => own.has(id))) throw new Problem('not_found')
  }

  #mayWriteMore({ user }: Viewer): void {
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

  #say(
    chatId: string,
    { text, pictures = [] }: { text: string; pictures?: readonly string[] },
  ): void {
    this.#add(chatId, { role: 'user', text, pictures: [...pictures], state: 'done' })
  }

  /** Begins to write. Whoever has asked does not wait for it. */
  #answer(chat: Row, help?: Help): void {
    if (this.#isOver) throw new Problem('internal')
    const before = this.#messagesOf(chat.id)
      // An answer that never came would only confuse it.
      .filter(({ text, steps }) => text !== '' || steps.length > 0)
    const message = this.#add(chat.id, { role: 'assistant', state: 'writing', model: chat.model })
    const { promise: done, resolve: finish } = Promise.withResolvers<undefined>()
    const writing: Writing = {
      ...{
        message,
        userId: chat.userId,
        isLoading: false,
        thinking: '',
        text: '',
        steps: [],
        done,
      },
      ...{ controller: new AbortController(), listeners: new Set() },
      isTrial: chat.kind === 'trial',
    }
    this.#writing.set(chat.id, writing)
    this.#tell(chat)
    void this.#write(chat, writing, before, help).finally(() => {
      finish(undefined)
    })
  }

  async #write(chat: Row, writing: Writing, before: readonly Told[], help?: Help): Promise<void> {
    const { signal } = writing.controller
    const { db, log } = this.#core
    const save = (end: Partial<Pick<ChatMessage, 'state' | 'problem' | 'facts'>> = {}) => {
      const { text, thinking, steps, message } = writing
      db.update(chatMessages)
        .set({ text, thinking, steps, ...end })
        .where(eq(chatMessages.id, message))
        .run()
    }
    const say = (news: AnswerNews) => {
      for (const listener of writing.listeners) listener(news)
    }
    const begunAt = this.#core.now().getTime()
    const saving = setInterval(save, saveMs)
    let end: Pick<ChatMessage, 'state' | 'problem' | 'facts'>
    try {
      const found = this.#talkOf(chat.app)
      if (!found) throw new Problem('not_found')
      const context = found.context(signal)
      const messages: Said[] = []
      for (const one of before) messages.push(...(await this.#toldAgain(one)))
      const { model } = chat
      const settings = help ? this.#settingsFor(chat, help) : chat.settings
      if (help && chat.kind === 'chat' && !(await found.talk.look(context, model)).usesTools) {
        throw new Problem('invalid', { detail: 'no_tools' })
      }
      if (help?.page) {
        const name = 'look_at_page'
        messages.push(
          { role: 'assistant', text: '', calls: [{ name, input: {} }] },
          { role: 'tool', name, text: help.page },
        )
      }
      let facts = nothingYet
      for (let turn = 0; ; turn++) {
        const tools = help && turn < mostTurns ? help.toolbox.offers() : undefined
        const calls: ToolCall[] = []
        const before = writing.text.length
        const question = { model, messages, settings, tools }
        // Between two turns a new paragraph begins.
        const isNew = { thinking: turn > 0, text: turn > 0 }
        for await (const piece of found.talk.answer(context, question)) {
          if ('facts' in piece) facts = together(facts, piece.facts)
          else if ('calls' in piece) calls.push(...piece.calls)
          else if ('loading' in piece) {
            writing.isLoading = true
            say(soFar(writing))
          } else {
            const more = { thinking: '', text: '', ...piece }
            writing.isLoading = false
            for (const part of ['thinking', 'text'] as const) {
              if (isNew[part] && writing[part] && more[part]) more[part] = `\n\n${more[part]}`
              if (more[part]) isNew[part] = false
              writing[part] += more[part]
            }
            say({ type: 'more', ...more })
            // Some models think although nobody wants it, and only mark where it ends.
            const end = writing.text.indexOf(endOfThoughts, before)
            if (end >= 0) {
              const thought = writing.text.slice(before, end).replace('<think>', '').trim()
              writing.thinking = [writing.thinking, thought].filter(Boolean).join('\n\n')
              const answer = writing.text.slice(end + endOfThoughts.length).trimStart()
              writing.text = writing.text.slice(0, before) + answer
              say(soFar(writing))
            }
            if (writing.text.length + writing.thinking.length > mostWritten) {
              writing.controller.abort(tooLong)
            }
          }
        }
        if (!help || !tools || calls.length === 0) break
        messages.push({ role: 'assistant', text: writing.text.slice(before).trim(), calls })
        for (const call of calls) {
          signal.throwIfAborted()
          messages.push(await this.#use(help.toolbox, call, writing, say))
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
    // Somebody who stopped it has not found out anything.
    if (chat.kind === 'trial' && end.state !== 'stopped') {
      const { app, model } = chat
      const worked = end.state === 'done' && writing.steps.some(({ state }) => state === 'done')
      const ms = this.#core.now().getTime() - begunAt
      this.#helper.tried({ app, model, at: this.#now(), worked, ms })
      publish(this.#core, ['/helper'], (viewer) => administrates(this.#core, viewer))
    }
    this.#writing.delete(chat.id)
    say({ type: 'end' })
    this.#tell(chat)
  }

  /** A message as the model gets it. What became of its proposals it hears as an answer to them. */
  async #toldAgain({ role, text, steps, pictures }: Told): Promise<Said[]> {
    if (role === 'user') {
      if (pictures.length === 0) return [{ role, text }]
      const all = await Promise.all(pictures.map((id) => pictureForModel(this.#core, id)))
      const shown = all.flat()
      return [{ role, text, ...(shown.length > 0 && { pictures: shown }) }]
    }
    const proposals = steps.filter((step) => step.type === 'proposal')
    return [
      ...(proposals.length > 0
        ? [
            {
              ...{ role, text: '' },
              calls: proposals.map(({ app, action, input }) => ({
                name: `${app}__${action.replaceAll('.', '_')}`,
                input,
              })),
            },
            ...proposals.map(({ app, action, state }) => ({
              ...{ role: 'tool' as const, text: fates[state] },
              name: `${app}__${action.replaceAll('.', '_')}`,
            })),
          ]
        : []),
      ...(text ? [{ role, text }] : []),
    ]
  }

  /** Uses one tool. Whoever watches sees that it does, and how it went. */
  async #use(
    toolbox: Tools,
    call: ToolCall,
    writing: Writing,
    say: (news: AnswerNews) => void,
  ): Promise<Said> {
    const put = (step: ChatStep) => {
      const others = writing.steps.filter(({ id }) => id !== step.id)
      writing.steps = [...others, step]
      say(soFar(writing))
    }
    const { text, step, stop } = await toolbox.run(call, put)
    // The same thing twice is one card.
    const isThere =
      step?.type === 'proposal' &&
      writing.steps.some(
        (one) =>
          one.type === 'proposal' &&
          one.kind === step.kind &&
          JSON.stringify([one.app, one.input]) === JSON.stringify([step.app, step.input]),
      )
    if (step && !isThere) put(step)
    if (stop) throw stop
    return { role: 'tool', name: call.name, text }
  }

  /** What somebody has set for this chat stays. The house rules come before it. */
  #settingsFor({ settings }: Row, { introduction, context, think = null }: Help): Row['settings'] {
    const { system, parameters } = settings
    return {
      ...(think !== null && { think }),
      ...settings,
      system: [introduction, system].filter(Boolean).join('\n\n'),
      parameters: { ...(context !== undefined && { num_ctx: context }), ...parameters },
    }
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
      [`/apps/${app}/chats`, `/chats/${id}`, '/helper/chats'],
      ({ user, viewingAs }) => user.id === userId && !viewingAs,
    )
  }
}

/** Those that nobody wanted back, and trials, which nobody looks at again. */
export function tidyChats({ db }: Core, before: string): void {
  db.delete(chats)
    .where(
      or(lt(chats.deletedAt, before), and(eq(chats.kind, 'trial'), lt(chats.createdAt, before))),
    )
    .run()
}
