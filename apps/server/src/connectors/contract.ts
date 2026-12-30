import type { AnswerFacts, ChatSettings, ConsoleSize, OpenedConsole } from '@let-there-be/shared'
import type { z } from 'zod'
import type { Readable } from 'node:stream'
import type { Channel, Http } from '../core/http.ts'

/** What a connector gets to work with. Never the request of a person: rights are not its business. */
export interface ConnectionContext<Config> {
  http: Http
  /** The address with its path. `http` does not leave its host. */
  address: URL
  config: Config
  /** What was typed in or handed over, by its name in `credentials`. */
  credentials: Readonly<Record<string, string>>
  signal: AbortSignal
  /**
   * The service has just been given another certificate, through this connection. If we hold on to
   * the old one, we hold on to the new one from now on. Then this context has served its time.
   */
  reissued: (old: string, fresh: string) => void
}

/** A part of a service that rights can be given for (docs/SECURITY.md section 4). */
export interface Area {
  id: string
  /** Whether a right can be about one single thing in it. */
  objects: boolean
  /** Single actions that can be allowed or forbidden, besides `see`, `use` and `manage`. */
  actions: readonly string[]
}

/** Something a page shows. */
export interface Read<Config, Query = unknown, Reply = unknown> {
  /** For the address: `/api/apps/<app>/reads/<id>`. */
  id: string
  area: string
  /** `see`, unless it makes the app work, or shows what only those should know who look after it. */
  need?: 'use' | 'manage'
  /** It has to think about it. Then the answer may take minutes. */
  slow?: boolean
  /** For the helper: what it finds out, in one English sentence. Without it, it has no such tool. */
  forModel?: string
  query: z.ZodType<Query>
  reply: z.ZodType<Reply>
  run: (context: ConnectionContext<Config>, query: Query) => Promise<Reply>
  /**
   * In an area where rights can be given for single things, one of these two is needed. The one
   * thing that it is about: whoever may not see it hears that it does not exist.
   */
  object?: (query: Query) => string
  /** Or what of the answer is left for somebody who may only see some of them. */
  only?: (reply: Reply, sees: (object: string) => boolean) => Reply
}

/** Whoever follows a long action. For a short one nobody does. */
export interface Listener {
  /** A line for the log. */
  say: (line: string) => void
  /** How far it is, in bytes. */
  measure: (progress: { done: number; total: number }) => void
}

/** A file on its way from a browser to the service. It passes through and is never kept with us. */
export interface Arriving {
  /** In bytes. */
  size: number
  stream: Readable
}

/** Something that changes the service. There is no other way to do so. */
export interface Action<Config, Input = unknown> {
  /** For the address, the rights and the log, for example `model.delete`. */
  id: string
  area: string
  need: 'use' | 'manage'
  /** How easily it is taken back (docs/SECURITY.md section 7). */
  level: 1 | 2 | 3
  /** For the helper, which only proposes it: what it does, in one English sentence. Never for level 3. */
  forModel?: string
  input: z.ZodType<Input>
  /** The ID of what it is done to: for the rights, and for what somebody confirms. */
  object: (input: Input) => string
  /** What people call it, if its ID says nothing to them. For the log, and to be typed at level 3. */
  name?: (context: ConnectionContext<Config>, object: string) => Promise<string>
  /** If it is more dangerous for this one thing than for others. */
  levelFor?: (context: ConnectionContext<Config>, object: string) => Promise<1 | 2 | 3>
  /** Takes longer than anybody waits. It becomes a task that goes on without a browser. */
  long?: boolean
  /**
   * For a long one that the service does by itself once it is told to: `run` begins it and gives back
   * under which name it is known there, and this waits until it is done. A restart of ours does not
   * begin it a second time.
   */
  follow?: (context: ConnectionContext<Config>, begun: string, listener: Listener) => Promise<void>
  /** Stops what `run` has begun. */
  cancel?: (context: ConnectionContext<Config>, begun: string) => Promise<void>
  /** For a long one: fills in what has to be decided once, for example the number of a new machine. */
  prepare?: (context: ConnectionContext<Config>, input: Input) => Promise<Input>
  /** For a long one that somebody stops: takes back what it had begun. */
  undo?: (context: ConnectionContext<Config>, input: Input) => Promise<void>
  /**
   * What `run` of a short one gives back is shown once to whoever did it, for example a new key. It is
   * neither kept nor logged.
   */
  tells?: true
  /**
   * For a long one that comes with a file: takes the file, and gives back what the service has begun
   * with it, in place of `run`. It is always level 1, and needs `follow`.
   */
  takes?: (context: ConnectionContext<Config>, input: Input, file: Arriving) => Promise<string>
  /** Fields that nobody may ever read again, such as a password. */
  hidden?: readonly string[]
  /** Whether it would take away the way by which whoever asks has come. `from` is their address. */
  cutsOff?: (context: ConnectionContext<Config>, input: Input, from: string) => Promise<boolean>
  /** Asked at once, before a long one becomes a task. Throws what would stop it. */
  check?: (context: ConnectionContext<Config>, input: Input) => Promise<void>
  /** A long one can be cut off by a restart, and then begins again. */
  run: (
    context: ConnectionContext<Config>,
    input: Input,
    listener: Listener,
  ) => Promise<string | undefined> | Promise<void>
}

export interface OpenConsole extends Channel {
  /** `screen` speaks VNC. */
  kind: OpenedConsole['kind']
  /** That VNC asks for. */
  password?: string
  /** Of a terminal. */
  resize?: (size: ConsoleSize) => void
}

/** Something people can sit at as if it stood before them. */
export interface Console<Config, Input = unknown> {
  /** `console.screen`: also what a right for it is called. */
  id: `console.${string}`
  area: string
  need: 'use' | 'manage'
  input: z.ZodType<Input>
  object: (input: Input) => string
  name?: (context: ConnectionContext<Config>, object: string) => Promise<string>
  open: (context: ConnectionContext<Config>, input: Input) => Promise<OpenConsole>
}

/** What a model wants to have done by a tool. */
export interface ToolCall {
  name: string
  input: unknown
}

/** What a model may use. */
export interface ToolOffer {
  name: string
  description: string
  /** A JSON schema. */
  input: Record<string, unknown>
}

/** A part of what was said before. */
export type Said =
  /** Pictures are JPEG, as Base64. */
  | { role: 'user'; text: string; pictures?: readonly string[] }
  | { role: 'assistant'; text: string; calls?: readonly ToolCall[] }
  /** What came out of a tool. */
  | { role: 'tool'; name: string; text: string }

/** One question to a model, with everything that was said before. */
export interface Question {
  model: string
  messages: readonly Said[]
  settings: ChatSettings
  tools?: readonly ToolOffer[] | undefined
}

/** An answer comes in many of these. */
export type Piece =
  /** The model is not in memory yet. That can take minutes. */

  | { loading: true }
  | { thinking: string }
  | { text: string }
  | { calls: readonly ToolCall[] }
  | { facts: AnswerFacts }

export interface WebResult {
  title: string
  url: string
  /** A part of the page. */
  text: string
}
export interface WebPage {
  title: string
  text: string
}

/** A service with models that somebody can talk to. */
export interface Talk<Config> {
  /** The area whose things are the models. Talking to one needs `use`. */
  area: string
  /** The name under which rights are given for a model. */
  object: (model: string) => string
  /**
   * What has to be known before the helper uses a model: whether it can call tools, and the host it
   * runs at if that is not the service itself. Throws if there is no such model.
   */
  look: (
    context: ConnectionContext<Config>,
    model: string,
  ) => Promise<{ usesTools: boolean; away: string | null }>
  /** If it can also search the web for them. Whoever wants that needs `use` in this area. */
  web?: {
    area: string
    search: (context: ConnectionContext<Config>, query: string) => Promise<WebResult[]>
    open: (context: ConnectionContext<Config>, url: string) => Promise<WebPage>
  }
  /** Ends when the answer does. The core stops it through the signal. */
  answer: (context: ConnectionContext<Config>, question: Question) => AsyncIterable<Piece>
}

/**
 * Work inside of a machine that we have made on this host, as root. Neither a person nor the helper can
 * begin it: only `core/renewing.ts` uses it.
 */
export interface Inside<Config> {
  /** Waits for the end, and gives back what it has said. */
  run: (
    context: ConnectionContext<Config>,
    machine: string,
    command: readonly string[],
  ) => Promise<string>
  /** A large file arrives in parts. Gives back their names, in order. */
  write: (
    context: ConnectionContext<Config>,
    machine: string,
    file: string,
    bytes: Buffer,
  ) => Promise<string[]>
}

export interface Health {
  version?: string
  /** The version of our agent beside it, if there is one. */
  agent?: string
  troubles?: readonly { kind: 'certificate_ends' | 'certificate_failed'; thing: string }[]
}

/** Everything the app knows about one kind of service (docs/CONNECTORS.md). */
export interface Connector<Config = unknown> {
  id: string
  /** Which modes it supports. The first is the default. */
  accounts: readonly ['shared' | 'perPerson', ...('shared' | 'perPerson')[]]
  areas: readonly Area[]
  /** What it wants to know besides the address. Nothing secret. */
  config: z.ZodType<Config>
  /** What it needs to get in. The name is the one it is stored under. */
  credentials?: readonly {
    id: string
    secret: boolean
    /** Only those have it that our agent looks after. Nobody is asked for it. */
    optional?: boolean
  }[]
  /**
   * It speaks with our agent beside the service and never with the service itself, so an address that
   * somebody typed once is not the right one.
   */
  behindAgent?: true
  /** Seconds between two questions, while somebody has a page open and otherwise. */
  every: (config: Config) => { watched: number; otherwise: number }
  /**
   * One cheap call. Throws a `Problem` if the service is not well. Says its version if it has one, and
   * what somebody should look at although it works.
   */
  health: (context: ConnectionContext<Config>) => Promise<Health | undefined>
  reads?: readonly Read<Config>[]
  actions?: readonly Action<Config>[]
  consoles?: readonly Console<Config>[]
  talk?: Talk<Config>
  inside?: Inside<Config>
}

/** Keep what they know about their own input until it has been checked. */
export const read = <Config, Query, Reply>({
  object,
  only,
  ...own
}: Read<Config, Query, Reply>): Read<Config> => ({
  ...own,
  run: (context, query) => own.run(context, own.query.parse(query)),
  ...(object && { object: (query) => object(own.query.parse(query)) }),
  ...(only && { only: (reply, sees) => only(own.reply.parse(reply), sees) }),
})
export const action = <Config, Input>({
  check,
  cutsOff,
  prepare,
  undo,
  takes,
  ...own
}: Action<Config, Input>): Action<Config> => ({
  ...own,
  object: (input) => own.object(own.input.parse(input)),
  run: (context, input, listener) => own.run(context, own.input.parse(input), listener),
  ...(check && { check: (context, input) => check(context, own.input.parse(input)) }),
  ...(cutsOff && {
    cutsOff: (context, input, from) => cutsOff(context, own.input.parse(input), from),
  }),
  ...(prepare && { prepare: (context, input) => prepare(context, own.input.parse(input)) }),
  ...(undo && { undo: (context, input) => undo(context, own.input.parse(input)) }),
  ...(takes && {
    takes: (context, input, file) => takes(context, own.input.parse(input), file),
  }),
})

export const console = <Config, Input>(own: Console<Config, Input>): Console<Config> => ({
  ...own,
  object: (input) => own.object(own.input.parse(input)),
  open: (context, input) => own.open(context, own.input.parse(input)),
})

/** For the list of all: from here on nobody has to know what each one wants to know. */
export const connector = <Config>(own: Connector<Config>): Connector => {
  const {
    config,
    every,
    health,
    reads = [],
    actions = [],
    consoles = [],
    talk,
    inside,
    ...rest
  } = own
  // Forgetting it would show everything to everybody, and nobody would notice.
  const open = reads.find(
    ({ area, object, only }) =>
      !object && !only && rest.areas.some(({ id, objects }) => id === area && objects),
  )
  const loud = actions.find(({ level, forModel }) => level === 3 && forModel !== undefined)
  const heavy = actions.find(({ takes, follow, level }) => takes && (!follow || level > 1))
  if (heavy) throw new Error(`${rest.id}: ${heavy.id} comes with a file, and nobody can ask first`)
  if (loud) throw new Error(`${rest.id}: ${loud.id} is nothing for the helper (docs/HELPER.md)`)
  if (open) throw new Error(`${rest.id}: ${open.id} does not say whom it shows what`)
  const web = talk?.web
  const known = (context: ConnectionContext<unknown>): ConnectionContext<Config> => ({
    ...context,
    config: config.parse(context.config),
  })
  return {
    ...rest,
    config,
    every: (given) => every(config.parse(given)),
    health: (context) => health(known(context)),
    ...(talk && {
      talk: {
        ...{ area: talk.area, object: talk.object },
        look: (context, model) => talk.look(known(context), model),
        answer: (context, question) => talk.answer(known(context), question),
        ...(web && {
          web: {
            ...web,
            search: (context, query) => web.search(known(context), query),
            open: (context, url) => web.open(known(context), url),
          },
        }),
      },
    }),
    ...(inside && {
      inside: {
        run: (context, machine, command) => inside.run(known(context), machine, command),
        write: (context, machine, file, bytes) =>
          inside.write(known(context), machine, file, bytes),
      },
    }),
    reads: reads.map((one) => ({
      ...one,
      run: (context, query) => one.run(known(context), query),
    })),
    consoles: consoles.map(({ name, ...one }) => ({
      ...one,
      open: (context, input) => one.open(known(context), input),
      ...(name && {
        name: (context: ConnectionContext<unknown>, object: string) => name(known(context), object),
      }),
    })),
    actions: actions.map(
      ({ check, cutsOff, name, levelFor, follow, cancel, prepare, undo, takes, ...one }) => ({
        ...one,
        run: (context, input, listener) => one.run(known(context), input, listener),
        ...(check && {
          check: (context: ConnectionContext<unknown>, input: unknown) =>
            check(known(context), input),
        }),
        ...(cutsOff && {
          cutsOff: (context: ConnectionContext<unknown>, input: unknown, from: string) =>
            cutsOff(known(context), input, from),
        }),
        ...(prepare && {
          prepare: (context: ConnectionContext<unknown>, input: unknown) =>
            prepare(known(context), input),
        }),
        ...(undo && {
          undo: (context: ConnectionContext<unknown>, input: unknown) =>
            undo(known(context), input),
        }),
        ...(takes && {
          takes: (context: ConnectionContext<unknown>, input: unknown, file: Arriving) =>
            takes(known(context), input, file),
        }),
        ...(name && {
          name: (context: ConnectionContext<unknown>, object: string) =>
            name(known(context), object),
        }),
        ...(levelFor && {
          levelFor: (context: ConnectionContext<unknown>, object: string) =>
            levelFor(known(context), object),
        }),
        ...(follow && {
          follow: (context: ConnectionContext<unknown>, begun: string, listener: Listener) =>
            follow(known(context), begun, listener),
        }),
        ...(cancel && {
          cancel: (context: ConnectionContext<unknown>, begun: string) =>
            cancel(known(context), begun),
        }),
      }),
    ),
  }
}
