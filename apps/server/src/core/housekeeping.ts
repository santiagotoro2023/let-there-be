import { and, inArray, isNotNull, lt } from 'drizzle-orm'
import { activity, alertMutes, alerts, sessions, tasks } from '../db/schema.ts'
import { tidyChats } from './chats.ts'
import type { Core } from './core.ts'
import type { Job } from './schedule.ts'
import { longestDays } from './sessions.ts'
import { tidyUploads } from './uploads.ts'

/** One day more than the database itself insists on (`db/open.ts`), so that the clocks agree. */
const activityDays = 366
/** Finished tasks and past alerts. What was done stands in the activity log anyway. */
const pastDays = 90

/** Throws away what nobody needs any more. */
export function tidyUp(core: Core): void {
  const { db, now } = core
  const before = (days: number) => new Date(now().getTime() - days * 24 * 60 * 60_000).toISOString()
  db.delete(activity)
    .where(lt(activity.at, before(activityDays)))
    .run()
  // They are refused already. This only keeps the table small.
  db.delete(sessions)
    .where(lt(sessions.createdAt, before(longestDays)))
    .run()
  // One that failed waits for somebody to decide, however long that takes.
  const over = inArray(tasks.state, ['done', 'undone'])
  db.delete(tasks)
    .where(and(over, lt(tasks.endedAt, before(pastDays))))
    .run()
  db.delete(alerts)
    .where(and(isNotNull(alerts.endedAt), lt(alerts.endedAt, before(pastDays))))
    .run()
  tidyUploads(core)
  tidyChats(core, before(1))
  db.delete(alertMutes).where(lt(alertMutes.until, now().toISOString())).run()
}

export const housekeeping: Job = { id: 'housekeeping', when: { at: [4, 30] }, run: tidyUp }
