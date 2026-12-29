import { createHash, randomBytes, randomInt, randomUUIDv7 } from 'node:crypto'
import { builtInRoles, type Language, type Zone } from '@let-there-be/shared'
import { eq } from 'drizzle-orm'
import { roles, users } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import { countAttempt, sourceOf } from './attempts.ts'
import type { Core } from './core.ts'
import { hasFactor, useAppCode, usePasskey, useRecoveryCode } from './factors.ts'
import { hashPassword, isGoodEnough, isPassword } from './passwords.ts'
import {
  createSession,
  endSessionsOf,
  isSingle,
  mayEnter,
  renewSession,
  type Role,
  type Session,
  type User,
  type Viewer,
} from './sessions.ts'

/** From where and with what somebody comes. */
export interface Visitor {
  address: string
  device: string
  zone: Zone
}

/** The four roles exist in every installation. A new version may bring changes to them. */
export function seedRoles({ db }: Pick<Core, 'db'>): void {
  for (const id of builtInRoles) {
    const row = { id, base: id, factorDemanded: id === 'owner' || id === 'admin' }
    db.insert(roles).values(row).onConflictDoNothing().run()
  }
}

export const hasPeople = ({ db }: Pick<Core, 'db'>): boolean =>
  db.select({ id: users.id }).from(users).limit(1).get() !== undefined

/** What somebody types and what makes a person unique. */
export const signInName = (name: string): string =>
  name.normalize('NFKC').replaceAll(/\s+/g, ' ').trim().toLowerCase()

function whoIs(core: Core, id: string): { user: User; role: Role } {
  const found = core.db
    .select({ user: users, role: roles })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, id))
    .get()
  if (!found) throw new Problem('wrong')
  return found
}

/* The first person. */

/**
 * The code in the server's log. Whoever installs the app can read it, a stranger who finds the
 * page first cannot. Lives in memory: every start without people makes a new one.
 */
export class SetupCode {
  readonly #letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  readonly code: string
  /** Browsers that have typed it. They need not do it again after closing the window. */
  readonly #passed = new Set<string>()

  constructor() {
    this.code = Array.from({ length: 8 }, () =>
      this.#letters.charAt(randomInt(this.#letters.length)),
    ).join('')
  }

  enter(core: Core, visitor: Visitor, typed: string): string {
    if (hasPeople(core)) throw new Problem('conflict')
    const attempt = countAttempt(core, { account: 'setup', address: sourceOf(visitor.address) })
    if (typed.toUpperCase().replaceAll(/[\s-]/g, '') !== this.code) throw new Problem('wrong')
    attempt.wasRight()
    const token = randomBytes(32).toString('base64url')
    this.#passed.add(this.#hash(token))
    return token
  }

  has(token: string | undefined): boolean {
    return token !== undefined && this.#passed.has(this.#hash(token))
  }

  #hash(token: string) {
    return createHash('sha256').update(token).digest('base64url')
  }
}

/** Makes the owner and signs them in. They still owe a second factor. */
export async function createOwner(
  core: Core,
  visitor: Visitor,
  { name, password, language }: { name: string; password: string; language: Language },
): Promise<string> {
  if (!isGoodEnough(password, name)) throw new Problem('invalid', { detail: 'password' })
  const passwordHash = await hashPassword(password)
  const id = randomUUIDv7()
  core.db.transaction((tx) => {
    // Checked again after the wait: two windows could press the button at the same moment.
    if (hasPeople({ db: core.db })) throw new Problem('conflict')
    tx.insert(users)
      .values({
        id,
        name: signInName(name),
        displayName: name,
        passwordHash,
        roleId: 'owner',
        language,
        createdAt: core.now().toISOString(),
      })
      .run()
  })
  return createSession(core, { ...visitor, userId: id, stage: 'factor', method: 'password' })
}

/* Signing in. */

function enter(
  core: Core,
  visitor: Visitor,
  { user, role }: { user: User; role: Role },
  method: Session['method'],
): string {
  if (user.state !== 'active') throw new Problem('wrong')
  const may = mayEnter(core, { role, method, zone: visitor.zone })
  // Only said to somebody who has just proven who they are.
  if (may !== true) throw new Problem('forbidden', { detail: may })
  const owes = role.factorDemanded && isSingle(method) && !hasFactor(core, user.id)
  return createSession(core, {
    ...visitor,
    userId: user.id,
    stage: owes ? 'factor' : 'full',
    method,
  })
}

/** First half. Gives back a session that is either good or waits for the code. */
export async function signInWithPassword(
  core: Core,
  visitor: Visitor,
  { name, password }: { name: string; password: string },
): Promise<string> {
  const account = signInName(name)
  const attempt = countAttempt(core, { account, address: sourceOf(visitor.address) })
  const user = core.db.select().from(users).where(eq(users.name, account)).get()
  const right = await isPassword(user?.passwordHash, password)
  if (!user || !right || user.state !== 'active') throw new Problem('wrong')
  attempt.wasRight()
  // Whoever has only passkeys and a password proves the second half with a passkey or a code on
  // paper, so they are asked as well.
  if (hasFactor(core, user.id)) {
    return createSession(core, {
      ...visitor,
      userId: user.id,
      stage: 'code',
      method: 'password+code',
    })
  }
  return enter(core, visitor, whoIs(core, user.id), 'password')
}

/** The code from the phone, or one from the paper. */
function takeCode(core: Core, visitor: Visitor, userId: string, code: string): void {
  const attempt = countAttempt(core, {
    account: `code ${userId}`,
    address: sourceOf(visitor.address),
  })
  if (!useAppCode(core, userId, code) && !useRecoveryCode(core, userId, code)) {
    throw new Problem('wrong')
  }
  attempt.wasRight()
}

/** Second half. */
export function signInWithCode(core: Core, visitor: Visitor, viewer: Viewer, code: string): string {
  const { session, user, role } = viewer
  if (session.stage !== 'code') throw new Problem('conflict')
  const may = mayEnter(core, { role, method: session.method, zone: visitor.zone })
  if (may !== true) throw new Problem('forbidden', { detail: may })
  takeCode(core, visitor, user.id, code)
  const at = core.now().toISOString()
  return renewSession(core, session.id, { stage: 'full', createdAt: at, provenAt: at })
}

/** Somebody else has vouched for them. `secondFactor`: also that they asked for two things. */
export function signInWithSso(
  core: Core,
  visitor: Visitor,
  userId: string,
  secondFactor: boolean,
): string {
  const { user, role } = whoIs(core, userId)
  if (secondFactor || !hasFactor(core, userId)) {
    return enter(core, visitor, { user, role }, secondFactor ? 'sso+factor' : 'sso')
  }
  if (user.state !== 'active') throw new Problem('wrong')
  return createSession(core, { ...visitor, userId, stage: 'code', method: 'sso+factor' })
}

export async function signInWithPasskey(
  core: Core,
  visitor: Visitor,
  answer: Parameters<typeof usePasskey>[1],
): Promise<string> {
  return enter(core, visitor, whoIs(core, await usePasskey(core, answer)), 'passkey')
}

/** "Sign in again" before something that cannot be undone. */
export async function proveAgain(
  core: Core,
  visitor: Visitor,
  { session, user }: Viewer,
  proof: { password: string } | { code: string } | { passkey: Parameters<typeof usePasskey>[1] },
): Promise<string> {
  if ('passkey' in proof) {
    if ((await usePasskey(core, proof.passkey)) !== user.id) throw new Problem('wrong')
  } else if ('code' in proof) {
    takeCode(core, visitor, user.id, proof.code)
  } else {
    const attempt = countAttempt(core, {
      account: user.name,
      address: sourceOf(visitor.address),
    })
    if (!(await isPassword(user.passwordHash, proof.password))) throw new Problem('wrong')
    attempt.wasRight()
  }
  return renewSession(core, session.id, { provenAt: core.now().toISOString() })
}

/** Ends all other sessions, because somebody else may be in one of them. */
export async function changePassword(core: Core, viewer: Viewer, next: string): Promise<string> {
  const { user, session } = viewer
  if (!isGoodEnough(next, user.displayName)) throw new Problem('invalid', { detail: 'password' })
  const passwordHash = await hashPassword(next)
  core.db.update(users).set({ passwordHash }).where(eq(users.id, user.id)).run()
  endSessionsOf(core, user.id, session.id)
  return renewSession(core, session.id)
}
