import { eq, lt, sql } from 'drizzle-orm'
import { attempts } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import type { Core } from './core.ts'

const minute = 60_000
const hour = 60 * minute

/** The addresses of one IPv6 connection share their first half. Each could be used once. */
export const sourceOf = (address: string): string => {
  if (!address.includes(':')) return address
  const [head = '', tail] = address.split('::')
  const front = head.split(':').filter(Boolean)
  const back = tail?.split(':').filter(Boolean) ?? []
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - front.length - back.length)
  return [...front, ...Array<string>(zeros).fill('0'), ...back].slice(0, 4).join(':')
}

type Row = typeof attempts.$inferSelect

/** How long to wait until the next attempt counts. */
const waits = {
  /** After five: 1 minute, then twice as long each time, up to 15. Never a lock for good. */
  account: ({ count, lastAt }: Row, now: number) => {
    if (count < 5) return 0
    return Date.parse(lastAt) + Math.min(2 ** (count - 5), 15) * minute - now
  },
  /** Twenty in an hour. */
  address: ({ count, firstAt }: Row, now: number) =>
    count < 20 ? 0 : Date.parse(firstAt) + hour - now,
}
const forgets = { account: 24 * hour, address: hour }
type Kind = keyof typeof waits

/**
 * Counts before the check and takes it back afterwards if it was right. Otherwise a hundred
 * attempts at the same moment would all find the counter at zero.
 */
export function countAttempt(core: Core, who: Record<Kind, string>): { wasRight: () => void } {
  const now = core.now().getTime()
  const at = new Date(now).toISOString()
  const keys = (['account', 'address'] as const).map((kind) => ({
    kind,
    key: core.vault.fingerprint(who[kind], 'attempts', kind),
  }))
  return core.db.transaction((tx) => {
    tx.delete(attempts)
      .where(lt(attempts.lastAt, new Date(now - 24 * hour).toISOString()))
      .run()
    const rows = keys.map(({ kind, key }) => {
      const row = tx.select().from(attempts).where(eq(attempts.key, key)).get()
      const start = kind === 'address' ? row?.firstAt : row?.lastAt
      return { kind, key, row: start && now - Date.parse(start) < forgets[kind] ? row : undefined }
    })
    const wait = Math.max(...rows.map(({ kind, row }) => (row ? waits[kind](row, now) : 0)))
    if (wait > 0) throw new Problem('too_many', { retryAfterMs: wait })
    for (const { key, row } of rows) {
      const next = { count: (row?.count ?? 0) + 1, firstAt: row?.firstAt ?? at, lastAt: at }
      tx.insert(attempts)
        .values({ key, ...next })
        .onConflictDoUpdate({ target: attempts.key, set: next })
        .run()
    }
    return {
      wasRight: () => {
        const { db } = core
        for (const { kind, key } of rows) {
          // The account starts afresh. The address only gets this one back: whoever knows one
          // password could otherwise try as many others as they like.
          if (kind === 'account') db.delete(attempts).where(eq(attempts.key, key)).run()
          else {
            const less = { count: sql`${attempts.count} - 1` }
            db.update(attempts).set(less).where(eq(attempts.key, key)).run()
          }
        }
      },
    }
  })
}
