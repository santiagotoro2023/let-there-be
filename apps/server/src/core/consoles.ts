import { randomBytes } from 'node:crypto'
import type { AppActivity, OpenedConsole } from '@let-there-be/shared'
import type { Console, OpenConsole } from '../connectors/contract.ts'
import { Problem } from '../problem.ts'
import type { Apps } from './apps.ts'
import type { Core } from './core.ts'
import { may, seesApp, type Rights } from './rights.ts'
import { hashOf, type Viewer } from './sessions.ts'
import { getSetting, networkSettings } from './settings.ts'

/** So long a service may take to open one. */
const patienceMs = 20_000
/** So long somebody has to look into it. The page does that at once. */
const waitMs = 30_000

interface Place {
  app: string
  id: string
  object: string
}
interface Waiting extends Place {
  session: string
  console: OpenConsole
  timer: NodeJS.Timeout
}

/**
 * Consoles of connected apps. This server opens them itself and stands in between, so that neither
 * the key of the app nor its ticket for the console ever reaches a browser.
 */
export class Consoles {
  readonly #core: Core
  readonly #apps: Apps
  readonly #waiting = new Map<string, Waiting>()

  constructor(core: Core, apps: Apps) {
    this.#core = core
    this.#apps = apps
  }

  /** For the log, before anything is opened. */
  async plan({ rights }: Viewer, app: string, id: string, input: unknown) {
    const { connector, found, context, object } = this.#look(rights, app, id, input)
    const isAllowed = this.#isAllowed(rights, { app, id, object }, found)
    const called = isAllowed ? await found.name?.(context, object).catch(() => undefined) : object
    return { kind: `${connector}.${id}` as AppActivity, app, thing: called ?? object }
  }

  async open(viewer: Viewer, app: string, id: string, input: unknown): Promise<OpenedConsole> {
    const { found, context, object } = this.#look(viewer.rights, app, id, input)
    if (!this.#isAllowed(viewer.rights, { app, id, object }, found)) throw new Problem('forbidden')
    this.#mustBeNear(viewer)
    const console = await found.open(context, input)
    const token = randomBytes(24).toString('base64url')
    const key = hashOf(token)
    const timer = setTimeout(() => {
      this.#waiting.delete(key)
      console.close()
    }, waitMs)
    this.#waiting.set(key, { app, id, object, console, timer, session: viewer.session.id })
    return { token, kind: console.kind, password: console.password ?? null }
  }

  /** Hands it to the page that asked for it. */
  take(viewer: Viewer, token: string): Place & { console: OpenConsole } {
    const key = hashOf(token)
    const waiting = this.#waiting.get(key)
    if (waiting?.session !== viewer.session.id) throw new Problem('not_found')
    this.#waiting.delete(key)
    clearTimeout(waiting.timer)
    const { app, id, object, console } = waiting
    return { app, id, object, console }
  }

  /** Whether somebody may go on sitting there. Rights change, and people go somewhere else. */
  mayStay(viewer: Viewer, place: Place): boolean {
    const connector = this.#apps.reach(place.app)?.connector
    const found = connector?.consoles?.find((one) => one.id === place.id)
    return (
      found !== undefined &&
      seesApp(viewer.rights, place.app) &&
      this.#isAllowed(viewer.rights, place, found) &&
      getSetting(this.#core, networkSettings)[viewer.zone].consoles
    )
  }

  close(): void {
    for (const { console, timer } of this.#waiting.values()) {
      clearTimeout(timer)
      console.close()
    }
    this.#waiting.clear()
  }

  #look(rights: Rights, app: string, id: string, input: unknown) {
    const reached = seesApp(rights, app) ? this.#apps.reach(app) : undefined
    const found = reached?.connector.consoles?.find((one) => one.id === id)
    if (!reached || !found) throw new Problem('not_found')
    const wanted = found.input.safeParse(input)
    if (!wanted.success) {
      throw new Problem('invalid', { detail: wanted.error.issues[0]?.path.join('.') ?? '' })
    }
    const context = reached.context(AbortSignal.timeout(patienceMs))
    return { connector: reached.connector.id, found, context, object: found.object(wanted.data) }
  }

  #isAllowed(rights: Rights, { app, id, object }: Place, { area, need }: Console<unknown>) {
    return may(rights, { app, area, need, action: id, objects: [object] })
  }

  /** docs/SECURITY.md section 2: from the internet only where the owner has switched it on. */
  #mustBeNear({ zone }: Viewer): void {
    if (!getSetting(this.#core, networkSettings)[zone].consoles) {
      throw new Problem('forbidden', { detail: 'network' })
    }
  }
}
