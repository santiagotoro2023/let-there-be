import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { alerts, jobs } from '../db/schema.ts'
import { startTestServer, type TestServer } from '../testing/server.ts'
import { lastDue, pause, Schedule, type Job } from './schedule.ts'

let server: TestServer
beforeEach(async () => {
  server = await startTestServer()
})
afterEach(() => server.close())

/** Lets what has begun come to its end. */
const settle = () => new Promise((done) => setTimeout(done, 5))

describe('ARCHITECTURE, live data: waiting after a failure', () => {
  it('takes 5, 10, 20, 40, then always 60, with up to a fifth more', () => {
    expect([1, 2, 3, 4, 5, 20].map((failures) => pause(failures, false, 0) / 1000)).toEqual([
      5, 10, 20, 40, 60, 60,
    ])
    expect(pause(1, false, 1)).toBe(6000)
    expect(pause(1, true, 0)).toBe(5 * 60_000)
  })
})

describe('the last time it was due', () => {
  it('is today or yesterday, by the clock of the house', () => {
    const at = (hour: number, minute: number) => new Date(2026, 11, 29, hour, minute)
    expect(lastDue(at(4, 30), [4, 30])).toEqual(at(4, 30))
    expect(lastDue(at(4, 29), [4, 30])).toEqual(new Date(2026, 11, 28, 4, 30))
  })
})

describe('the schedule', () => {
  let runs: string[]
  let fails: boolean
  const often: Job = {
    id: 'often',
    when: { every: () => 60_000 },
    run: () => {
      runs.push('often')
      if (fails) throw new Error('broken')
    },
  }
  const daily: Job = {
    id: 'daily',
    when: { at: [4, 30] },
    run: () => {
      runs.push('daily')
      if (fails) throw new Error('broken')
    },
  }
  beforeEach(() => {
    runs = []
    fails = false
  })
  const tick = async (schedule: Schedule) => {
    schedule.tick()
    await settle()
  }

  it('repeats something after a while, counted from its end', async () => {
    const schedule = new Schedule(server.core, [often])
    await tick(schedule)
    server.wait({ seconds: 59 })
    await tick(schedule)
    expect(runs).toHaveLength(1)
    server.wait({ seconds: 1 })
    await tick(schedule)
    expect(runs).toHaveLength(2)
  })

  it('does what is daily once a day, and makes up for a day without power', async () => {
    const schedule = new Schedule(server.core, [daily])
    await tick(schedule)
    // Not on the first day, when nothing is there yet.
    expect(runs).toHaveLength(0)
    server.wait({ days: 1 })
    await tick(schedule)
    await tick(schedule)
    expect(runs).toHaveLength(1)
    server.wait({ days: 3 })
    const afterRestart = new Schedule(server.core, [daily])
    await tick(afterRestart)
    await tick(afterRestart)
    expect(runs).toHaveLength(2)
  })

  it('tries again, raises an alert after three failures and ends it by itself', async () => {
    const schedule = new Schedule(server.core, [daily])
    await tick(schedule)
    server.wait({ days: 1 })
    fails = true
    const open = () => server.core.db.select().from(alerts).where(eq(alerts.key, 'job:daily')).get()
    for (const minutes of [0, 7, 13]) {
      server.wait({ minutes })
      expect(open()).toBeUndefined()
      await tick(schedule)
    }
    expect(runs).toHaveLength(3)
    expect(open()).toMatchObject({ kind: 'job_failed', thing: 'daily', endedAt: null })
    fails = false
    server.wait({ minutes: 25 })
    await tick(schedule)
    expect(open()?.endedAt).not.toBeNull()
    expect(server.core.db.select().from(jobs).all()).toHaveLength(1)
  })

  it('never does the same thing twice at once, and holds up nothing else', async () => {
    const { promise, resolve } = Promise.withResolvers<undefined>()
    const slow: Job = {
      id: 'slow',
      when: { every: () => 0 },
      run: () => {
        runs.push('slow')
        return promise
      },
    }
    const schedule = new Schedule(server.core, [slow, often])
    await tick(schedule)
    server.wait({ minutes: 5 })
    await tick(schedule)
    expect(runs).toEqual(['slow', 'often', 'often'])
    resolve(undefined)
    await schedule.stop()
  })
})
