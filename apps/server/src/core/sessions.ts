import { createHash, randomBytes, randomUUIDv7 } from 'node:crypto'
import type { OwnSession, Zone } from '@let-there-be/shared'
import { and, eq, ne } from 'drizzle-orm'
import { roles, sessions, users } from '../db/schema.ts'
import type { Core } from './core.ts'
import { hasFactor } from './factors.ts'
import { rightsOf, type Rights } from './rights.ts'
import { getSetting, networkSettings } from './settings.ts'

const minute = 60_000
const hour = 60 * minute
/** Whatever happens, after this somebody signs in again. */
export const longestDays = 30
/** The time to look up the code on the phone. */
const codeMinutes = 10
/** "Sign in again" (docs/SECURITY.md section 5). */
const freshMinutes = 10

export type Session = typeof sessions.$inferSelect
export type User = typeof users.$inferSelect
export type Role = typeof roles.$inferSelect

/** Somebody who has at least given name and password. */
export interface Viewer {
  session: Session
  user: User
  role: Role
  zone: Zone
  /** Looks through the eyes of somebody else and cannot change anything. */
  viewingAs: boolean
  rights: Rights
}

export const hashOf = (token: string) => createHash('sha256').update(token).digest('base64url')

export interface NewSession {
  userId: string
  stage: Session['stage']
  method: Session['method']
  device: string
  address: string
  zone: Zone
}

/** Gives back the token. It exists nowhere else. */
export function createSession({ db, now }: Core, session: NewSession): string {
  const token = randomBytes(32).toString('base64url')
  const at = now().toISOString()
  db.insert(sessions)
    .values({
      ...session,
      id: randomUUIDv7(),
      tokenHash: hashOf(token),
      createdAt: at,
      lastUsedAt: at,
      provenAt: at,
      device: session.device.slice(0, 300),
    })
    .run()
  return token
}

/** The same session with a new token, after everything that changes what it is worth. */
export function renewSession({ db }: Core, id: string, change: Partial<Session> = {}): string {
  const token = randomBytes(32).toString('base64url')
  db.update(sessions)
    .set({ ...change, tokenHash: hashOf(token) })
    .where(eq(sessions.id, id))
    .run()
  return token
}

export const endSession = ({ db }: Core, id: string): void => {
  db.delete(sessions).where(eq(sessions.id, id)).run()
}

export const endSessionsOf = ({ db }: Core, userId: string, except = ''): void => {
  db.delete(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.id, except)))
    .run()
}

/** Whether only one thing was proven. The other two ways ask for a second factor themselves. */
export const isSingle = (method: Session['method']): boolean =>
  method === 'password' || method === 'sso'

/** Whether somebody may be signed in from there, in the way they did it. */
export function mayEnter(
  core: Core,
  { role, method, zone }: { role: Role; method: Session['method']; zone: Zone },
): true | 'second_factor' | 'passkey' | 'not_here' {
  const rules = getSetting(core, networkSettings)[zone]
  if (role.base === 'owner') {
    if (rules.ownerSignIn === 'never') return 'not_here'
    if (rules.ownerSignIn === 'passkey' && method !== 'passkey') return 'passkey'
  }
  if (rules.secondFactor === 'always' && isSingle(method)) return 'second_factor'
  return true
}

/** Checked anew for every request: rights, networks and people change while sessions run. */
export function findSession(
  core: Core,
  token: string,
  zone: Zone,
  /** False: a page that nobody touches asks by itself. That does not keep the session alive. */
  touch = true,
): Viewer | undefined {
  const { db } = core
  const now = core.now().getTime()
  const found = db
    .select({ session: sessions, user: users, role: roles })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(sessions.tokenHash, hashOf(token)))
    .get()
  if (!found) return undefined
  const { session, user, role } = found
  const age = now - Date.parse(session.createdAt)
  const idle = now - Date.parse(session.lastUsedAt)
  const { idleHours } = getSetting(core, networkSettings)[zone]
  const over =
    user.state !== 'active' ||
    age > longestDays * 24 * hour ||
    idle > idleHours * hour ||
    (session.stage === 'code' && age > codeMinutes * minute)
  if (over) {
    endSession(core, session.id)
    return undefined
  }
  // Signed in at home with a password alone, now on the way: the session waits until they are back.
  if (session.stage === 'full' && mayEnter(core, { role, method: session.method, zone }) !== true) {
    return undefined
  }
  if (touch && (idle > minute || session.zone !== zone)) {
    db.update(sessions)
      .set({ lastUsedAt: new Date(now).toISOString(), zone })
      .where(eq(sessions.id, session.id))
      .run()
    const lastSeenAt = new Date(now).toISOString()
    db.update(users).set({ lastSeenAt }).where(eq(users.id, user.id)).run()
  }
  // Somebody became an admin a minute ago: before they go on, they set up a second factor.
  const owes =
    session.stage === 'full' &&
    role.factorDemanded &&
    isSingle(session.method) &&
    !hasFactor(core, user.id)
  return {
    session: owes ? { ...session, stage: 'factor' } : session,
    ...{ user, role, zone },
    viewingAs: false,
    rights: rightsOf(core, { userId: user.id, role }),
  }
}

/** Owners and admins, from where they may administrate. */
export const administrates = (core: Core, { role: { base }, zone }: Viewer): boolean =>
  (base === 'owner' || base === 'admin') && getSetting(core, networkSettings)[zone].administration

export const isFresh = ({ now }: Core, { session }: Viewer): boolean =>
  now().getTime() - Date.parse(session.provenAt) < freshMinutes * minute

/** Where somebody is signed in. Half a sign-in is none. */
export const listSessions = ({ db }: Core, userId: string, current?: string): OwnSession[] =>
  db
    .select()
    .from(sessions)
    .where(and(eq(sessions.userId, userId), eq(sessions.stage, 'full')))
    .all()
    .map(({ id, device, address, zone, createdAt, lastUsedAt }) => ({
      ...{ id, device, address, zone, createdAt, lastUsedAt },
      current: id === current,
    }))

/** What the browser there says it is. For the activity log. */
export const deviceOf = (core: Core, userId: string, id: string): string | undefined =>
  listSessions(core, userId).find((session) => session.id === id)?.device
