import { eq } from 'drizzle-orm'
import { jobs } from '../db/schema.ts'
import { raise, resolve } from './alerts.ts'
import type { Core } from './core.ts'

const second = 1000
const minute = 60 * second

/** Something that happens by plan. */
export interface Job {
  id: string
  /**
   * Again so long after the last time ended, or once a day at this hour and minute of the time zone
   * the server is set to. A day that was missed is made up for.
   */
  when: { every(core: Core): number } | { at: readonly [hour: number, minute: number] }
  run(core: Core, signal: AbortSignal): Promise<void> | void
}

/** So often in a row is no accident any more. */
const worrying = 3

/** 5, 10, 20, 40, then 60: seconds for what runs all the time, minutes for what runs once a day. */
export function pause(failures: number, daily: boolean, random = Math.random()): number {
  const unit = daily ? minute : second
  // Up to a fifth more, so that everything that failed together does not come back together.
  return Math.min(5 * 2 ** (failures - 1), 60) * unit * (1 + random * 0.2)
}

/** The last moment at which it should have happened. */
export function lastDue(now: Date, [hour, min]: readonly [number, number]): Date {
  const due = new Date(now)
  due.setHours(hour, min, 0, 0)
  if (due > now) due.setDate(due.getDate() - 1)
  return due
}

interface State {
  running: Promise<void> | undefined
  /** When it last ended, in this process. */
  endedAt: number | undefined
  failures: number
  /** After a failure: not before. */
  notBefore: number
}

export class Schedule {
  readonly #core: Core
  readonly #jobs: readonly Job[]
  readonly #states = new Map<string, State>()
  readonly #controller = new AbortController()
  #timer: NodeJS.Timeout | undefined

  constructor(core: Core, all: readonly Job[]) {
    this.#core = core
    this.#jobs = all
  }

  start(): void {
    this.tick()
    this.#timer = setInterval(() => {
      this.tick()
    }, second)
  }

  async stop(): Promise<void> {
    clearInterval(this.#timer)
    this.#controller.abort()
    await Promise.all([...this.#states.values()].flatMap(({ running }) => running ?? []))
  }

  /** Begins what is due. One slow job never holds up another, and never runs twice at once. */
  tick(): void {
    for (const job of this.#jobs) {
      const state = this.#states.get(job.id) ?? {
        ...{ running: undefined, endedAt: undefined, failures: 0, notBefore: 0 },
      }
      this.#states.set(job.id, state)
      if (state.running || !this.#isDue(job, state)) continue
      state.running = this.#run(job, state).finally(() => {
        state.running = undefined
      })
    }
  }

  #isDue({ id, when }: Job, { endedAt, notBefore }: State): boolean {
    const now = this.#core.now()
    if (now.getTime() < notBefore) return false
    if ('every' in when) {
      return endedAt === undefined || now.getTime() - endedAt >= when.every(this.#core)
    }
    const worked = this.#core.db.select().from(jobs).where(eq(jobs.id, id)).get()?.workedAt
    if (worked) return new Date(worked) < lastDue(now, when.at)
    // The first day: begin with the next time, not at once.
    this.#remember(id)
    return false
  }

  #remember(id: string): void {
    const workedAt = this.#core.now().toISOString()
    this.#core.db
      .insert(jobs)
      .values({ id, workedAt })
      .onConflictDoUpdate({ target: jobs.id, set: { workedAt } })
      .run()
  }

  async #run(job: Job, state: State): Promise<void> {
    const { signal } = this.#controller
    const { id, when } = job
    const daily = 'at' in when
    try {
      await job.run(this.#core, signal)
      if (signal.aborted) return
      if (daily) this.#remember(id)
      if (state.failures >= worrying) resolve(this.#core, `job:${id}`)
      state.failures = 0
    } catch (error) {
      if (signal.aborted) return
      state.failures += 1
      state.notBefore = this.#core.now().getTime() + pause(state.failures, daily)
      this.#core.log.warn({ err: error, job: id, failures: state.failures }, 'a job failed')
      if (state.failures === worrying) {
        raise(this.#core, { key: `job:${id}`, kind: 'job_failed', thing: id })
      }
    }
    state.endedAt = this.#core.now().getTime()
  }
}
