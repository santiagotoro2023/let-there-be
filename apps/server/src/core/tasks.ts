import { randomUUIDv7 } from 'node:crypto'
import type { Task as TaskView, TaskDetails } from '@let-there-be/shared'
import { and, asc, desc, eq, inArray, lt } from 'drizzle-orm'
import type { z } from 'zod'
import { taskLog, tasks, taskSteps } from '../db/schema.ts'
import { withoutValues } from '../log.ts'
import { Problem } from '../problem.ts'
import { raise, resolve } from './alerts.ts'
import type { Core } from './core.ts'
import { publish } from './events.ts'
import { seesApp } from './rights.ts'
import { administrates, type Viewer } from './sessions.ts'

export type Progress = NonNullable<TaskView['progress']>

/** What a step has at hand. */
export interface StepContext<Input> {
  core: Core
  taskId: string
  input: Input
  /** What the steps before gave back, by their IDs. While undoing also its own. */
  results: Readonly<Record<string, unknown>>
  /** Ends when somebody takes the task back, and when the server stops. */
  signal: AbortSignal
  /** For the log that curious people open. */
  say: (line: string) => void
  /** How far it is, in bytes. */
  measure: (progress: Progress) => void
}

/**
 * One step. The server can stop in the middle of it, and then begins it again: it has to look at
 * what is there already instead of doing it twice. The same goes for `undo`, which also runs for a
 * step that was never finished.
 */
export interface Step<Input> {
  id: string
  /** What it gives back is kept, so it never contains a credential. */
  run(context: StepContext<Input>): Promise<unknown>
  undo?(context: StepContext<Input>): Promise<void>
}

export interface TaskKind<Input> {
  id: string
  input: z.ZodType<Input>
  /** The name of what it is about. */
  thing(input: Input): string
  app?(input: Input): string | null
  /** What it is, if one kind stands for many things. */
  called?(input: Input): string
  /** Who may let it go on or take it back. Without this: admins. */
  isFor?(viewer: Viewer, input: Input): boolean
  /** Once it is done there is nothing to take back. Until then it can be stopped. */
  lasting?: boolean
  /** It cannot be begun again, because what it began with is gone. Taking it back can. */
  once?(input: Input): boolean
  /** People see one thing that is being done, not its steps. */
  whole?: boolean
  /** Tasks with the same one wait for each other. */
  lock?(input: Input): string
  steps: readonly Step<Input>[]
}

type Row = typeof tasks.$inferSelect
type StepRow = typeof taskSteps.$inferSelect

/** After so many interruptions the step itself is probably what kills the server. */
const mostBegun = 5
/** Lines kept per task. Programs can say a lot. */
const mostLines = 2000

const isActive = ({ state }: Row): boolean => state === 'running' || state === 'undoing'

/** Whoever started it, and admins unless the app is hidden from them. */
const maySee =
  (core: Core, { userId, app }: Pick<Row, 'userId' | 'app'>) =>
  (viewer: Viewer): boolean =>
    userId === viewer.user.id ||
    (administrates(core, viewer) && (app === null || seesApp(viewer.rights, app)))

/** Runs long jobs step by step and writes everything down, so that a restart changes nothing. */
export class Tasks {
  readonly #core: Core
  readonly #kinds: ReadonlyMap<string, TaskKind<unknown>>
  /** What is being worked on in this moment. */
  readonly #active = new Map<string, { controller: AbortController; ended: Promise<void> }>()
  readonly #halt = new AbortController()
  /** Only in memory: after a restart it says anew how far it is. */
  readonly #progress = new Map<string, Progress>()

  constructor(core: Core, kinds: readonly TaskKind<unknown>[]) {
    this.#core = core
    this.#kinds = new Map(kinds.map((kind) => [kind.id, kind]))
  }

  /** Goes on with what a restart has interrupted. */
  start(): void {
    this.#wake()
  }

  /** Interrupts everything. It goes on at the next start. */
  async stop(): Promise<void> {
    this.#halt.abort()
    const active = [...this.#active.values()]
    for (const { controller } of active) controller.abort()
    await Promise.all(active.map(({ ended }) => ended))
  }

  begin<Input>(kind: TaskKind<Input>, input: Input, userId: string | null): string {
    if (this.#kinds.get(kind.id) !== kind) throw new Error(`${kind.id} is not registered`)
    const id = randomUUIDv7()
    this.#core.db.transaction((tx) => {
      tx.insert(tasks)
        .values({
          ...{ id, kind: kind.id, input, userId, state: 'running' },
          thing: withoutValues(kind.thing(input)),
          app: kind.app?.(input) ?? null,
          lock: kind.lock?.(input) ?? null,
          createdAt: this.#now(),
        })
        .run()
      tx.insert(taskSteps)
        .values(
          kind.steps.map((step, position) => ({
            ...{ taskId: id, position, id: step.id, begun: 0 },
            state: 'waiting' as const,
          })),
        )
        .run()
    })
    this.#tell(id)
    this.#wake()
    return id
  }

  /** Goes on where it failed, in the direction it was going. */
  repeat(viewer: Viewer, id: string): void {
    const row = this.#changeable(viewer, id)
    if (!this.#canRepeat(row)) throw new Problem('conflict')
    this.#restart(row, row.problem?.undoing ? 'undoing' : 'running')
  }

  /** Takes everything back, also what is being done right now. */
  undo(viewer: Viewer, id: string): void {
    const row = this.#changeable(viewer, id)
    if (!this.#canUndo(row)) throw new Problem('conflict')
    this.#restart(row, 'undoing')
    this.#active.get(id)?.controller.abort()
  }

  list(viewer: Viewer): TaskView[] {
    const { db } = this.#core
    const active = db
      .select()
      .from(tasks)
      .where(inArray(tasks.state, ['running', 'undoing']))
      .all()
    const ended = db
      .select()
      .from(tasks)
      .where(inArray(tasks.state, ['done', 'failed', 'undone']))
      .orderBy(desc(tasks.endedAt))
      .all()
    return [...active.reverse(), ...ended]
      .filter((row) => maySee(this.#core, row)(viewer))
      .slice(0, 50)
      .map((row) => this.#describe(row))
  }

  /** One of them, if this person may know that it exists. */
  read(viewer: Viewer, id: string): TaskDetails {
    const row = this.#rowOf(id)
    if (!maySee(this.#core, row)(viewer)) throw new Problem('not_found')
    const lines = this.#core.db
      .select({ at: taskLog.at, step: taskLog.step, text: taskLog.text })
      .from(taskLog)
      .where(eq(taskLog.taskId, id))
      .orderBy(desc(taskLog.id))
      .limit(500)
      .all()
    return {
      ...this.#describe(row),
      steps: this.#shownOf(row).map((step) => ({
        ...{ id: step.id, state: step.state, startedAt: step.startedAt, endedAt: step.endedAt },
      })),
      log: lines.reverse(),
      canUndo: this.#canUndo(row) && this.#isFor(viewer, row),
      canRepeat: this.#canRepeat(row) && this.#isFor(viewer, row),
    }
  }

  #canRepeat({ state, problem, kind, input }: Row): boolean {
    if (state !== 'failed') return false
    return Boolean(problem?.undoing) || !this.#kinds.get(kind)?.once?.(input)
  }

  /** What it is about, for whoever may know. */
  nameOf(viewer: Viewer, id: string): string | undefined {
    const row = this.#core.db.select().from(tasks).where(eq(tasks.id, id)).get()
    return row && maySee(this.#core, row)(viewer) ? row.thing : undefined
  }

  #isFor(viewer: Viewer, { kind, input }: Row): boolean {
    return this.#kinds.get(kind)?.isFor?.(viewer, input) ?? administrates(this.#core, viewer)
  }

  /** The one they want to change, if they may. */
  #changeable(viewer: Viewer, id: string): Row {
    const row = this.#rowOf(id)
    if (!maySee(this.#core, row)(viewer)) throw new Problem('not_found')
    if (!this.#isFor(viewer, row)) throw new Problem('forbidden')
    return row
  }

  /** A function, because it changes while somebody waits. */
  #stopped(): boolean {
    return this.#halt.signal.aborted
  }

  #now(): string {
    return this.#core.now().toISOString()
  }

  #rowOf(id: string): Row {
    const row = this.#core.db.select().from(tasks).where(eq(tasks.id, id)).get()
    if (!row) throw new Problem('not_found')
    return row
  }

  #stepsOf(id: string): StepRow[] {
    const own = eq(taskSteps.taskId, id)
    return this.#core.db.select().from(taskSteps).where(own).orderBy(asc(taskSteps.position)).all()
  }

  #shownOf({ id, kind }: Row): Pick<StepRow, 'id' | 'state' | 'startedAt' | 'endedAt'>[] {
    const steps = this.#stepsOf(id)
    const [first] = steps
    if (!first || !this.#kinds.get(kind)?.whole) return steps
    const { state, endedAt } = steps.findLast((step) => step.state !== 'waiting') ?? first
    const isOver = state !== 'done' || steps.every((step) => step.state === 'done')
    return [{ ...first, state: isOver ? state : 'running', endedAt: isOver ? endedAt : null }]
  }

  #describe(row: Row): TaskView {
    const { id, app, thing, createdAt, endedAt, problem } = row
    const kind = this.#kinds.get(row.kind)?.called?.(row.input) ?? row.kind
    const progress = this.#progress.get(id) ?? null
    const state = isActive(row) && !this.#active.has(id) ? 'waiting' : row.state
    return { id, kind, app, thing, state, createdAt, endedAt, problem, progress }
  }

  /** What is finished stays, unless every step can be taken back. */
  #canUndo(row: Row): boolean {
    if (row.state === 'undoing' || row.state === 'undone') return false
    const { steps = [], lasting = false } = this.#kinds.get(row.kind) ?? {}
    if (lasting && row.state === 'done') return false
    return row.state === 'done'
      ? steps.every((step) => 'undo' in step)
      : steps.some((step) => 'undo' in step)
  }

  #tell(id: string): void {
    const row = this.#rowOf(id)
    publish(this.#core, ['/tasks', `/tasks/${id}`], maySee(this.#core, row))
  }

  #restart({ id, kind }: Row, state: 'running' | 'undoing'): void {
    const { db } = this.#core
    // What is one thing for people is also begun again as one.
    const isNew = state === 'running' && this.#kinds.get(kind)?.whole
    db.update(tasks).set({ state, problem: null, endedAt: null }).where(eq(tasks.id, id)).run()
    db.update(taskSteps)
      .set({ begun: 0, ...(isNew && { state: 'waiting', result: null }) })
      .where(eq(taskSteps.taskId, id))
      .run()
    resolve(this.#core, `task:${id}`)
    this.#tell(id)
    this.#wake()
  }

  /** Begins everything that may run and does not yet. */
  #wake(): void {
    if (this.#stopped()) return
    const rows = this.#core.db
      .select()
      .from(tasks)
      .where(inArray(tasks.state, ['running', 'undoing']))
      .orderBy(asc(tasks.id))
      .all()
    const locks = new Set(rows.filter(({ id }) => this.#active.has(id)).map(({ lock }) => lock))
    for (const { id, lock } of rows) {
      if (this.#active.has(id) || (lock !== null && locks.has(lock))) continue
      locks.add(lock)
      const controller = new AbortController()
      const entry = { controller, ended: Promise.resolve() }
      this.#active.set(id, entry)
      entry.ended = this.#drive(id, entry).finally(() => {
        this.#active.delete(id)
        if (this.#stopped()) return
        this.#tell(id)
        this.#wake()
      })
    }
  }

  /** One step after the other, until there is nothing left to do. */
  async #drive(id: string, entry: { controller: AbortController }): Promise<void> {
    // Whoever has just begun it gets their answer first.
    await Promise.resolve()
    while (!this.#stopped()) {
      const row = this.#rowOf(id)
      if (!isActive(row)) return
      const steps = this.#stepsOf(id)
      const undoing = row.state === 'undoing'
      const next = undoing
        ? steps.findLast(({ state }) => state !== 'waiting' && state !== 'undone')
        : steps.find(({ state }) => state !== 'done')
      if (!next) {
        const state = undoing ? 'undone' : 'done'
        this.#core.db
          .update(tasks)
          .set({ state, endedAt: this.#now() })
          .where(eq(tasks.id, id))
          .run()
        return
      }
      // Taking it back has ended the old signal. What is done from now on needs a new one.
      if (entry.controller.signal.aborted) entry.controller = new AbortController()
      try {
        await this.#take(row, steps, next, entry.controller.signal)
      } catch (error) {
        if (this.#stopped()) return
        // Interrupted because somebody takes it back: that is no failure.
        if (!undoing && this.#rowOf(id).state === 'undoing') continue
        this.#fail(row, next, error)
        return
      }
    }
  }

  async #take(row: Row, steps: StepRow[], step: StepRow, signal: AbortSignal): Promise<void> {
    const kind = this.#kinds.get(row.kind)
    const code = kind?.steps[step.position]
    // An update has changed the steps while the task was running.
    if (!kind || code?.id !== step.id) throw new Problem('unsupported_version')
    if (step.begun >= mostBegun) throw new Problem('internal', { detail: 'interrupted' })
    const undoing = row.state === 'undoing'
    const set = (change: Partial<StepRow>) => {
      const own = and(eq(taskSteps.taskId, row.id), eq(taskSteps.position, step.position))
      this.#core.db.update(taskSteps).set(change).where(own).run()
      this.#tell(row.id)
    }
    const begun = step.begun + 1
    set(undoing ? { begun } : { begun, state: 'running', startedAt: this.#now(), endedAt: null })
    const context: StepContext<unknown> = {
      core: this.#core,
      taskId: row.id,
      input: kind.input.parse(row.input),
      results: Object.fromEntries(steps.map(({ id, result }) => [id, result])),
      signal,
      say: (line) => {
        this.#say(row, step.id, line)
      },
      measure: (progress) => {
        const { done, total } = progress
        const last = this.#progress.get(row.id)
        const part = (one: Progress) => Math.floor((one.done / one.total) * 100)
        this.#progress.set(row.id, progress)
        // Pages hear of each percent, not of each kilobyte.
        if (last?.total !== total || part(last) !== part({ done, total })) this.#tell(row.id)
      },
    }
    if (undoing) {
      await code.undo?.(context)
      if (!this.#stopped()) set({ state: 'undone', result: null, endedAt: this.#now() })
      return
    }
    const result = (await code.run(context)) ?? null
    if (!this.#stopped()) set({ state: 'done', result, endedAt: this.#now() })
  }

  #fail(row: Row, step: StepRow, error: unknown): void {
    const { db, log } = this.#core
    const undoing = row.state === 'undoing'
    const known = error instanceof Problem ? error : new Problem('internal', {}, { cause: error })
    if (known.body.code === 'internal') log.error({ err: error, step: step.id }, 'a task failed')
    const { code, detail = '' } = known.body
    const endedAt = this.#now()
    const problem = { code, detail: withoutValues(detail), undoing }
    const own = and(eq(taskSteps.taskId, row.id), eq(taskSteps.position, step.position))
    db.transaction((tx) => {
      tx.update(taskSteps).set({ state: 'failed', endedAt }).where(own).run()
      tx.update(tasks).set({ state: 'failed', problem, endedAt }).where(eq(tasks.id, row.id)).run()
    })
    const { id, app, thing, userId } = row
    raise(this.#core, { key: `task:${id}`, kind: 'task_failed', app, thing, userId })
  }

  #say({ id }: Row, step: string, line: string): void {
    if (this.#stopped()) return
    const { db } = this.#core
    const { lastInsertRowid } = db
      .insert(taskLog)
      .values({ taskId: id, step, at: this.#now(), text: withoutValues(line).slice(0, 2000) })
      .run()
    // The number counts for all tasks together, so this keeps at least as many as promised.
    if (Number(lastInsertRowid) % 500 === 0) {
      const kept = db
        .select({ id: taskLog.id })
        .from(taskLog)
        .where(eq(taskLog.taskId, id))
        .orderBy(desc(taskLog.id))
        .limit(1)
        .offset(mostLines)
        .get()
      const old = kept && and(eq(taskLog.taskId, id), lt(taskLog.id, kept.id))
      if (old) db.delete(taskLog).where(old).run()
    }
    this.#tell(id)
  }
}
