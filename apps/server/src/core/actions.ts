import { z } from 'zod'
import type { AppActivity } from '@let-there-be/shared'
import type { Connector, Listener, Read } from '../connectors/contract.ts'
import { Problem } from '../problem.ts'
import type { Apps } from './apps.ts'
import type { Core } from './core.ts'
import { publish } from './events.ts'
import { may, seesApp, type Rights } from './rights.ts'
import type { Viewer } from './sessions.ts'
import type { TaskKind, Tasks } from './tasks.ts'

/** Longer than any service should need for something that somebody waits for. */
const patienceMs = 30_000

const nobody: Listener = { say: () => undefined, measure: () => undefined }

/** For the log and for confirmations. */
const actionName = ({ id }: Connector, action: string): AppActivity =>
  `${id}.${action}` as AppActivity

const longInput = z.strictObject({ app: z.string(), action: z.string(), input: z.unknown() })
type LongInput = z.infer<typeof longInput>

const actionOf = (connector: Connector, id: string) =>
  connector.actions?.find((one) => one.id === id)

/** Runs an action that takes long. Everything about it was checked before it began. */
export const longAction = (apps: Apps): TaskKind<LongInput> => ({
  id: 'app.action',
  input: longInput,
  thing: ({ app, action, input }) => {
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
  // The same thing twice at once helps nobody.
  lock: ({ app, action, input }) => `${app}:${action}:${JSON.stringify(input)}`,
  steps: [
    {
      id: 'run',
      run: async ({ core, input: { app, action, input }, signal, ...listener }) => {
        const reached = apps.reach(app)
        const found = reached && actionOf(reached.connector, action)
        if (!found) throw new Problem('not_found')
        await found.run(reached.context(signal), input, listener)
        tell(core, app)
      },
      // What it had begun is cut off by the signal.
      undo: () => Promise.resolve(),
    },
  ],
})

const tell = (core: Core, app: string) => {
  publish(core, [`/apps/${app}`], ({ rights }) => seesApp(rights, app))
}

/** An action that was found, with everything the door has to know about it. */
export interface Planned {
  id: string
  level: 1 | 2 | 3
  /** What it is done to. */
  object: string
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
    const { area } = found
    // Whoever may see one single thing in it gets the list, and in it only that one.
    if (!seesArea(rights, app, area)) throw new Problem('forbidden')
    const sees = (object: string) => may(rights, { app, area, need: 'see', objects: [object] })
    const wanted = checked(found, query)
    const object = found.object?.(wanted)
    if (object !== undefined && !sees(object)) throw new Problem('not_found')
    const answer = await found.run(context(AbortSignal.timeout(patienceMs)), wanted)
    return found.reply.parse(found.only ? found.only(answer, sees) : answer)
  }

  /** What is asked for, before anything is done. The log says it also when it is refused. */
  plan({ rights }: Viewer, app: string, id: string, input: unknown): Planned {
    const { connector } = this.#reach(rights, app)
    const found = actionOf(connector, id)
    if (!found) throw new Problem('not_found')
    const { area, need, level } = found
    const object = found.object(checked({ query: found.input }, input))
    const isAllowed = may(rights, { app, area, need, action: id, objects: [object] })
    const deed = { action: actionName(connector, id), object: `${app}/${object}` }
    return { id, level, object, deed, isAllowed }
  }

  /** What somebody is about to confirm. Undefined if there is no such thing for them. */
  toConfirm(
    { rights }: Viewer,
    { action, object }: { action: string; object: string },
  ): { level: 2 | 3; name: string } | undefined {
    const at = object.indexOf('/')
    const app = object.slice(0, at)
    const name = object.slice(at + 1)
    const connector = seesApp(rights, app) ? this.#apps.reach(app)?.connector : undefined
    if (!connector || !action.startsWith(`${connector.id}.`)) return undefined
    const found = actionOf(connector, action.slice(connector.id.length + 1))
    if (!found || found.level === 1) return undefined
    const { id, area, need, level } = found
    if (!may(rights, { app, area, need, action: id, objects: [name] })) {
      throw new Problem('forbidden')
    }
    return { level, name }
  }

  /** @returns The task, if it is one that takes long. */
  async run(viewer: Viewer, app: string, id: string, input: unknown): Promise<{ task?: string }> {
    const { connector, context } = this.#reach(viewer.rights, app)
    const found = actionOf(connector, id)
    if (!found) throw new Problem('not_found')
    const own = context(AbortSignal.timeout(patienceMs))
    await found.check?.(own, input)
    if (found.long) {
      const task = this.#tasks.begin(this.#long, { app, action: id, input }, viewer.user.id)
      return { task }
    }
    await found.run(own, input, nobody)
    tell(this.#core, app)
    return {}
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

/** Also true for whoever may see only one thing in it. */
const seesArea = (rights: Rights, app: string, area: string): boolean =>
  may(rights, { app, area, need: 'see' }) ||
  rights.grants.some(
    (grant) =>
      grant.app === app &&
      grant.effect === 'allow' &&
      (grant.area === null || grant.area === area) &&
      grant.object !== null &&
      may(rights, { app, area, need: 'see', objects: [grant.object] }),
  )
