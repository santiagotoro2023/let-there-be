import { z } from 'zod'
import type { AppActivity } from '@let-there-be/shared'
import type {
  Action,
  Arriving,
  ConnectionContext,
  Connector,
  Listener,
  Read,
} from '../connectors/contract.ts'
import { Problem } from '../problem.ts'
import type { Apps } from './apps.ts'
import type { Core } from './core.ts'
import { publish } from './events.ts'
import { may, mayWithSome, seesApp, type Rights } from './rights.ts'
import type { Viewer } from './sessions.ts'
import type { TaskKind, Tasks } from './tasks.ts'
import { places } from './vault.ts'
import { plainAddress } from './zones.ts'

/** Longer than any service should need for something that somebody waits for. */
const patienceMs = 30_000
const slowMs = 5 * 60_000

const nobody: Listener = { say: () => undefined, measure: () => undefined }

/** For the log and for confirmations. */
const actionName = ({ id }: Connector, action: string): AppActivity =>
  `${id}.${action}` as AppActivity

const longInput = z.strictObject({
  ...{ app: z.string(), action: z.string(), input: z.unknown() },
  /** What people call the thing. */
  name: z.string().optional(),
  /** What the service has begun already, because a file came with it. */
  begun: z.string().optional(),
  /** Fields of the input that nobody may read, sealed. */
  sealed: z.record(z.string(), z.string()).optional(),
})
type LongInput = z.infer<typeof longInput>

const actionOf = (connector: Connector, id: string) =>
  connector.actions?.find((one) => one.id === id)

/** Runs an action that takes long. Everything about it was checked before it began. */
export const longAction = (apps: Apps): TaskKind<LongInput> => ({
  id: 'app.action',
  input: longInput,
  thing: ({ app, action, input, name }) => {
    if (name !== undefined) return name
    const connector = apps.reach(app)?.connector
    return (connector && actionOf(connector, action)?.object(input)) ?? ''
  },
  app: ({ app }) => app,
  called: ({ app, action }) => `${apps.reach(app)?.connector.id ?? app}.${action}`,
  // They may have lost the right since they began it.
  isFor: ({ rights }, { app, action, input }) => {
    const connector = seesApp(rights, app) ? apps.reach(app)?.connector : undefined
    const found = connector && actionOf(connector, action)
    if (!found) return false
    const { area, need } = found
    return may(rights, { app, area, need, action, objects: [found.object(input)] })
  },
  lasting: true,
  whole: true,
  // The file went through and was not kept.
  once: ({ begun }) => begun !== undefined,
  // The same thing twice at once helps nobody.
  lock: ({ app, action, input }) => `${app}:${action}:${JSON.stringify(input)}`,
  steps: [
    {
      id: 'run',
      run: async ({
        core,
        input: { app, action, input, sealed, begun: known },
        signal,
        ...listener
      }) => {
        if (known !== undefined) return known
        const { found, context } = look(apps, app, action)
        const whole = unsealed(core, { app, action, input, sealed })
        const begun = await found.run(context(signal), whole, listener)
        tell(core, app)
        return begun
      },
      // Mostly what it had begun is cut off by the signal.
      undo: async ({ core, input: { app, action, input }, results: { run: begun }, signal }) => {
        const { found, context } = look(apps, app, action)
        if (typeof begun === 'string') await found.cancel?.(context(signal), begun)
        await found.undo?.(context(signal), input)
        tell(core, app)
      },
    },
    {
      id: 'follow',
      run: async ({ core, input: { app, action }, results, signal, ...listener }) => {
        const { found, context } = look(apps, app, action)
        const { run: begun } = results
        if (typeof begun !== 'string' || !found.follow) return
        try {
          await found.follow(context(signal), begun, listener)
        } finally {
          tell(core, app)
        }
      },
      undo: () => Promise.resolve(),
    },
  ],
})

/** Takes out of what somebody wants what must not lie readable in the database. */
function seal(core: Core, action: Action<unknown>, app: string, input: unknown) {
  const { hidden = [], id } = action
  const open = { ...(input as Record<string, unknown>) }
  const sealed: Record<string, string> = {}
  for (const field of hidden) {
    const value = open[field]
    if (typeof value !== 'string') continue
    sealed[field] = core.vault.seal(value, ...places.task(app, id, field)).toString('base64')
    Reflect.deleteProperty(open, field)
  }
  return { input: open, ...(Object.keys(sealed).length > 0 && { sealed }) }
}

const unsealed = (core: Core, { app, action, input, sealed = {} }: LongInput): unknown => ({
  ...(input as object),
  ...Object.fromEntries(
    Object.entries(sealed).map(([field, value]) => [
      field,
      core.vault.open(Buffer.from(value, 'base64'), ...places.task(app, action, field)),
    ]),
  ),
})

function look(apps: Apps, app: string, action: string) {
  const reached = apps.reach(app)
  const found = reached && actionOf(reached.connector, action)
  if (!found) throw new Problem('not_found')
  return { found, context: reached.context }
}

const tell = (core: Core, app: string) => {
  publish(core, [`/apps/${app}`], ({ rights }) => seesApp(rights, app))
}

/** An action that was found, with everything the door has to know about it. */
export interface Planned {
  id: string
  level: 1 | 2 | 3
  /** What it is done to. */
  object: string
  /** What people call that. */
  name: string
  /** How a confirmation names it: the same action on another thing needs another one. */
  deed: { action: AppActivity; object: string }
  isAllowed: boolean
}

/** The one door to everything that a connected app can show and do (docs/CONNECTORS.md). */
export class Actions {
  readonly #core: Core
  readonly #apps: Apps
  readonly #tasks: Tasks
  readonly #long: TaskKind<LongInput>

  constructor(core: Core, apps: Apps, tasks: Tasks, long: TaskKind<LongInput>) {
    this.#core = core
    this.#apps = apps
    this.#tasks = tasks
    this.#long = long
  }

  async read({ rights }: Viewer, app: string, id: string, query: unknown): Promise<unknown> {
    const { connector, context } = this.#reach(rights, app)
    const found = connector.reads?.find((one) => one.id === id)
    if (!found) throw new Problem('not_found')
    const { area, need = 'see', slow } = found
    // Whoever may see one single thing in it gets the list, and in it only that one.
    if (!mayWithSome(rights, { app, area, need })) throw new Problem('forbidden')
    const sees = (object: string) => may(rights, { app, area, need, objects: [object] })
    const wanted = checked(found, query)
    const object = found.object?.(wanted)
    if (object !== undefined && !sees(object)) throw new Problem('not_found')
    const answer = await found.run(context(AbortSignal.timeout(slow ? slowMs : patienceMs)), wanted)
    return found.reply.parse(found.only ? found.only(answer, sees) : answer)
  }

  /** What is asked for, before anything is done. The log says it also when it is refused. */
  async plan({ rights }: Viewer, app: string, id: string, input: unknown): Promise<Planned> {
    const { connector, context } = this.#reach(rights, app)
    const found = actionOf(connector, id)
    if (!found) throw new Problem('not_found')
    const { area, need, level } = found
    const object = found.object(checked({ query: found.input }, input))
    const isAllowed = may(rights, { app, area, need, action: id, objects: [object] })
    const deed = { action: actionName(connector, id), object: `${app}/${object}` }
    // Whoever may not do it does not learn what it is called either.
    const about = isAllowed ? await this.#about(found, context, object) : { level, name: object }
    return { id, object, deed, isAllowed, ...about }
  }

  /** What somebody is about to confirm. Undefined if there is no such thing for them. */
  async toConfirm(
    { rights }: Viewer,
    { action, object }: { action: string; object: string },
  ): Promise<{ level: 1 | 2 | 3; name: string } | undefined> {
    const at = object.indexOf('/')
    const app = object.slice(0, at)
    const name = object.slice(at + 1)
    const reached = seesApp(rights, app) ? this.#apps.reach(app) : undefined
    if (!reached || !action.startsWith(`${reached.connector.id}.`)) return undefined
    const found = actionOf(reached.connector, action.slice(reached.connector.id.length + 1))
    if (!found || (found.level === 1 && !found.levelFor)) return undefined
    const { id, area, need } = found
    if (!may(rights, { app, area, need, action: id, objects: [name] })) {
      throw new Problem('forbidden')
    }
    return this.#about(found, reached.context, name)
  }

  /** That the app is away is said by the action itself, not by the question or the line in the log. */
  async #about(
    { level, name, levelFor }: Action<unknown>,
    context: (signal: AbortSignal) => ConnectionContext<unknown>,
    object: string,
  ): Promise<Pick<Planned, 'level' | 'name'>> {
    if (!name && !levelFor) return { level, name: object }
    const own = context(AbortSignal.timeout(patienceMs))
    const [called, now] = await Promise.all([
      name?.(own, object).catch(() => undefined),
      // Not knowing how dangerous it is counts as dangerous.
      levelFor?.(own, object).catch(() => 3 as const),
    ])
    return { level: now ?? level, name: called ?? object }
  }

  /**
   * @param from The address that the request came from.
   * @returns The task, if it is one that takes long.
   */
  async run(
    viewer: Viewer,
    app: string,
    id: string,
    input: unknown,
    from: string,
  ): Promise<{ task?: string; told?: string }> {
    const { connector, context } = this.#reach(viewer.rights, app)
    const found = actionOf(connector, id)
    if (!found) throw new Problem('not_found')
    if (found.takes) throw new Problem('invalid', { detail: 'file' })
    const own = context(AbortSignal.timeout(patienceMs))
    await found.check?.(own, input)
    if (await found.cutsOff?.(own, input, plainAddress(from))) {
      throw new Problem('conflict', { detail: 'own_way' })
    }
    if (found.long) {
      const { name } = await this.#about(found, context, found.object(input))
      const wanted = seal(this.#core, found, app, (await found.prepare?.(own, input)) ?? input)
      const all = { app, action: id, name, ...wanted }
      const task = this.#tasks.begin(this.#long, all, viewer.user.id)
      return { task }
    }
    const told = await found.run(own, input, nobody)
    tell(this.#core, app)
    return found.tells && typeof told === 'string' ? { told } : {}
  }

  /** One that comes with a file. The signal ends when whoever sends it has gone. */
  async take(
    viewer: Viewer,
    app: string,
    id: string,
    { input, file, signal }: { input: unknown; file: Arriving; signal: AbortSignal },
  ): Promise<{ task: string }> {
    const { connector, context } = this.#reach(viewer.rights, app)
    const found = actionOf(connector, id)
    if (!found?.takes) throw new Problem('not_found')
    await found.check?.(context(AbortSignal.timeout(patienceMs)), input)
    const begun = await found.takes(context(signal), input, file)
    const all = { app, action: id, name: found.object(input), input, begun }
    return { task: this.#tasks.begin(this.#long, all, viewer.user.id) }
  }

  #reach(rights: Rights, app: string) {
    const reached = seesApp(rights, app) ? this.#apps.reach(app) : undefined
    if (!reached) throw new Problem('not_found')
    return reached
  }
}

/** Only where, never what, as everywhere. */
function checked({ query }: Pick<Read<unknown>, 'query'>, value: unknown): unknown {
  const result = query.safeParse(value)
  if (result.success) return result.data
  throw new Problem('invalid', { detail: result.error.issues[0]?.path.join('.') ?? '' })
}
