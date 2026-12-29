import { randomBytes, randomInt, randomUUIDv7 } from 'node:crypto'
import { brand } from '@let-there-be/shared'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { and, count, eq, isNull, lt } from 'drizzle-orm'
import { Secret, TOTP } from 'otpauth'
import { passkeys, recoveryCodes, totpSecrets } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import type { Core } from './core.ts'
import { places } from './vault.ts'

export function factorsOf({ db }: Core, userId: string) {
  const keys = db.select({ n: count() }).from(passkeys).where(eq(passkeys.userId, userId)).get()
  const app = db
    .select()
    .from(totpSecrets)
    .where(and(eq(totpSecrets.userId, userId), eq(totpSecrets.confirmed, true)))
    .get()
  const codes = db
    .select({ n: count() })
    .from(recoveryCodes)
    .where(and(eq(recoveryCodes.userId, userId), isNull(recoveryCodes.usedAt)))
    .get()
  return { passkeys: keys?.n ?? 0, app: Boolean(app), recoveryCodes: codes?.n ?? 0 }
}

export function hasFactor(core: Core, userId: string): boolean {
  const { passkeys: keys, app } = factorsOf(core, userId)
  return keys > 0 || app
}

/* Codes from an app on the phone. */

const totp = (secret: string, label: string) =>
  new TOTP({ issuer: brand.name, label, secret, algorithm: 'SHA1', digits: 6, period: 30 })

/** Begins, or begins again. Works only after the first right code. */
export function startApp({ db, vault }: Core, user: { id: string; name: string }) {
  if (
    db
      .select()
      .from(totpSecrets)
      .where(and(eq(totpSecrets.userId, user.id), eq(totpSecrets.confirmed, true)))
      .get()
  ) {
    throw new Problem('conflict')
  }
  const key = new Secret({ buffer: new Uint8Array(randomBytes(20)).buffer }).base32
  const row = { secret: vault.seal(key, ...places.codeApp(user.id)), confirmed: false, lastStep: 0 }
  db.insert(totpSecrets)
    .values({ userId: user.id, ...row })
    .onConflictDoUpdate({ target: totpSecrets.userId, set: row })
    .run()
  return { key, address: totp(key, user.name).toString() }
}

/** One step before and after is fine, because clocks differ. Each code works once. */
export function useAppCode({ db, vault, now }: Core, userId: string, code: string, first = false) {
  const row = db
    .select()
    .from(totpSecrets)
    .where(and(eq(totpSecrets.userId, userId), eq(totpSecrets.confirmed, !first)))
    .get()
  const token = code.replaceAll(/\s/g, '')
  if (!row || !/^\d{6}$/.test(token)) return false
  const app = totp(vault.open(row.secret, ...places.codeApp(userId)), '')
  const timestamp = now().getTime()
  const delta = app.validate({ token, timestamp, window: 1 })
  if (delta === null) return false
  const step = app.counter({ timestamp }) + delta
  // In one statement, so that the same code cannot count twice at the same moment.
  const { changes } = db
    .update(totpSecrets)
    .set({ lastStep: step, confirmed: true })
    .where(and(eq(totpSecrets.userId, userId), lt(totpSecrets.lastStep, step)))
    .run()
  return changes === 1
}

export const removeApp = ({ db }: Core, userId: string): void => {
  db.delete(totpSecrets).where(eq(totpSecrets.userId, userId)).run()
}

/* Codes on paper. */

/** Without letters and digits that look alike. */
const letters = 'abcdefghjkmnpqrstuvwxyz23456789'
const spell = (length: number) =>
  Array.from({ length }, () => letters.charAt(randomInt(letters.length))).join('')
const plain = (code: string) => code.toLowerCase().replaceAll(/[^a-z\d]/g, '')

/** New ones replace all old ones. Shown once. */
export function makeRecoveryCodes({ db, vault }: Core, userId: string): string[] {
  const codes = Array.from({ length: 10 }, () => `${spell(5)}-${spell(5)}`)
  db.transaction((tx) => {
    tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId)).run()
    tx.insert(recoveryCodes)
      .values(
        codes.map((code) => ({
          id: randomUUIDv7(),
          userId,
          codeHash: vault.fingerprint(plain(code), 'recovery', userId),
        })),
      )
      .run()
  })
  return codes
}

export function useRecoveryCode({ db, vault, now }: Core, userId: string, code: string): boolean {
  const { changes } = db
    .update(recoveryCodes)
    .set({ usedAt: now().toISOString() })
    .where(
      and(
        eq(recoveryCodes.userId, userId),
        eq(recoveryCodes.codeHash, vault.fingerprint(plain(code), 'recovery', userId)),
        isNull(recoveryCodes.usedAt),
      ),
    )
    .run()
  return changes === 1
}

/* Passkeys. */

/** Questions to authenticators. Each is answered once, within five minutes. */
class Challenges {
  readonly #open = new Map<
    string,
    { challenge: string; userId: string | undefined; until: number }
  >()

  add(challenge: string, userId: string | undefined, now: number): string {
    // Strangers can ask for these. The oldest make room.
    for (const [id, { until }] of this.#open) {
      if (until > now && this.#open.size < 1000) break
      this.#open.delete(id)
    }
    const id = randomUUIDv7()
    this.#open.set(id, { challenge, userId, until: now + 5 * 60_000 })
    return id
  }

  take(id: string, userId: string | undefined, now: number): string {
    const found = this.#open.get(id)
    this.#open.delete(id)
    if (!found || found.until < now || found.userId !== userId) throw new Problem('wrong')
    return found.challenge
  }
}
const challenges = new Challenges()

export async function startPasskey(
  core: Core,
  user: { id: string; name: string; displayName: string },
) {
  const own = core.db.select().from(passkeys).where(eq(passkeys.userId, user.id)).all()
  const options = await generateRegistrationOptions({
    rpName: brand.name,
    rpID: core.origin.hostname,
    userID: new TextEncoder().encode(user.id),
    userName: user.name,
    userDisplayName: user.displayName,
    attestationType: 'none',
    excludeCredentials: own.map(({ id, transports }) => ({ id, transports })),
    // Found without typing a name, and only after a fingerprint, face or PIN.
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  })
  return {
    id: challenges.add(options.challenge, user.id, core.now().getTime()),
    options: { ...options },
  }
}

export async function addPasskey(
  core: Core,
  userId: string,
  { id, name, response }: { id: string; name: string; response: RegistrationResponseJSON },
): Promise<void> {
  const expectedChallenge = challenges.take(id, userId, core.now().getTime())
  const { registrationInfo } = await verifyRegistrationResponse({
    response,
    expectedChallenge,
    expectedOrigin: core.origin.origin,
    expectedRPID: core.origin.hostname,
    requireUserVerification: true,
  }).catch((error: unknown) => {
    throw new Problem('wrong', {}, { cause: error })
  })
  if (!registrationInfo) throw new Problem('wrong')
  const { credential } = registrationInfo
  core.db
    .insert(passkeys)
    .values({
      id: credential.id,
      userId,
      name,
      publicKey: Buffer.from(credential.publicKey),
      counter: credential.counter,
      transports: credential.transports ?? [],
      createdAt: core.now().toISOString(),
    })
    .run()
}

export async function askForPasskey(core: Core) {
  const options = await generateAuthenticationOptions({
    rpID: core.origin.hostname,
    userVerification: 'required',
  })
  return {
    id: challenges.add(options.challenge, undefined, core.now().getTime()),
    options: { ...options },
  }
}

/** Gives back whose passkey it was. */
export async function usePasskey(
  core: Core,
  { id, response }: { id: string; response: AuthenticationResponseJSON },
): Promise<string> {
  const now = core.now()
  const expectedChallenge = challenges.take(id, undefined, now.getTime())
  const known = core.db.select().from(passkeys).where(eq(passkeys.id, response.id)).get()
  if (!known) throw new Problem('wrong')
  const { verified, authenticationInfo } = await verifyAuthenticationResponse({
    response,
    expectedChallenge,
    expectedOrigin: core.origin.origin,
    expectedRPID: core.origin.hostname,
    requireUserVerification: true,
    credential: {
      id: known.id,
      publicKey: new Uint8Array(known.publicKey),
      counter: known.counter,
      transports: known.transports,
    },
  }).catch((error: unknown) => {
    throw new Problem('wrong', {}, { cause: error })
  })
  if (!verified) throw new Problem('wrong')
  core.db
    .update(passkeys)
    .set({ counter: authenticationInfo.newCounter, lastUsedAt: now.toISOString() })
    .where(eq(passkeys.id, known.id))
    .run()
  return known.userId
}
