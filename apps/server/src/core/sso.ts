import { randomBytes, randomUUIDv7 } from 'node:crypto'
import type { IdentityProvider } from '@let-there-be/shared'
import { and, eq } from 'drizzle-orm'
import * as openid from 'openid-client'
import { identities, identityProviders, roles, users } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import { signInName, signInWithSso, type Visitor } from './accounts.ts'
import type { Core } from './core.ts'
import { factorsOf } from './factors.ts'
import { Http } from './http.ts'
import { mayHandOut, roleOf } from './people.ts'
import { renewSession, type Viewer } from './sessions.ts'

type Provider = typeof identityProviders.$inferSelect

const providerOf = ({ db }: Core, id: string): Provider => {
  const found = db.select().from(identityProviders).where(eq(identityProviders.id, id)).get()
  if (!found) throw new Problem('not_found')
  return found
}

/** What went wrong at the provider, in our words. */
function asProblem(error: unknown): Problem {
  let now = error
  for (let depth = 0; now instanceof Error && depth < 5; depth++) {
    if (now instanceof Problem) return now
    // The provider answered: name or secret of this app are wrong, or the code is used up.
    if (now instanceof openid.ResponseBodyError && now.error === 'invalid_client') {
      return new Problem('credential_rejected')
    }
    now = now.cause
  }
  return new Problem('wrong', {}, { cause: error })
}

type Reachable = Pick<Provider, 'issuer' | 'clientId' | 'fingerprint'>

/** Reads where the provider keeps what, and proves on the way that it is one. */
async function connect(
  { allowLocal }: Core,
  { issuer, clientId, fingerprint }: Reachable,
  secret: string | undefined,
): Promise<openid.Configuration> {
  const base = new URL(issuer)
  const http = new Http({
    base,
    allowLocal,
    otherHosts: true,
    ...(fingerprint !== null && { fingerprint }),
  })
  const send: openid.CustomFetch = async (url, { method, headers, body, signal }) => {
    const text = body instanceof URLSearchParams ? body.toString() : body
    const answer = await http.send(url, {
      ...{ method, headers },
      ...(typeof text === 'string' && { body: text }),
      ...(signal && { signal }),
    })
    const empty = answer.status === 204 || answer.status === 304
    return new Response(empty ? null : new Uint8Array(answer.body), {
      status: answer.status,
      headers: answer.headers,
    })
  }
  // Without this the signature would not be checked, because the answer came directly.
  const execute = [openid.enableNonRepudiationChecks]
  // The library marks this as deprecated so that nobody uses it by accident. Fakes speak HTTP.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  if (allowLocal && base.protocol === 'http:') execute.push(openid.allowInsecureRequests)
  try {
    return await openid.discovery(
      base,
      clientId,
      {},
      secret === undefined ? openid.None() : openid.ClientSecretPost(secret),
      { [openid.customFetch]: send, execute },
    )
  } catch (error) {
    const problem = asProblem(error)
    // It answers, but not like a sign-in provider.
    throw problem.body.code === 'wrong' ? new Problem('unreachable', { detail: 'issuer' }) : problem
  }
}

const secretPlace = (id: string) => ['identity-provider', id, 'client-secret']

/** What the providers say about themselves changes rarely. An hour, so that new keys arrive. */
const known = new WeakMap<Core, Map<string, { until: number; config: openid.Configuration }>>()
const knownOf = (core: Core) => {
  const map = known.get(core) ?? new Map<string, { until: number; config: openid.Configuration }>()
  known.set(core, map)
  return map
}

async function configOf(core: Core, provider: Provider): Promise<openid.Configuration> {
  const map = knownOf(core)
  const now = core.now().getTime()
  const found = map.get(provider.id)
  if (found && found.until > now) return found.config
  const { clientSecret, id } = provider
  const secret = clientSecret ? core.vault.open(clientSecret, ...secretPlace(id)) : undefined
  const config = await connect(core, provider, secret)
  map.set(id, { until: now + 60 * 60_000, config })
  return config
}

/* The providers themselves. */

export interface NewProvider extends Omit<IdentityProvider, 'id' | 'hasSecret'> {
  clientSecret?: string | undefined
}

/** Whoever may add a provider decides what it hands out: the same rules as for giving a role. */
function checkRoles(
  core: Core,
  viewer: Viewer,
  { roleByGroup, newPeopleRoleId }: Pick<NewProvider, 'roleByGroup' | 'newPeopleRoleId'>,
): void {
  const ids = roleByGroup.map(({ roleId }) => roleId)
  if (newPeopleRoleId !== null) ids.push(newPeopleRoleId)
  for (const id of new Set(ids)) {
    const role = roleOf(core, id)
    // Owners are appointed here, by an owner, and never by a machine.
    if (role.base === 'owner') throw new Problem('invalid', { detail: 'role' })
    mayHandOut(core, viewer, role, [])
  }
}

export async function addProvider(
  core: Core,
  viewer: Viewer,
  { clientSecret, ...provider }: NewProvider,
): Promise<string> {
  checkRoles(core, viewer, provider)
  if (new URL(provider.issuer).protocol !== 'https:' && !core.allowLocal) {
    throw new Problem('invalid', { detail: 'issuer' })
  }
  await connect(core, provider, clientSecret)
  const id = randomUUIDv7()
  const sealed = clientSecret ? core.vault.seal(clientSecret, ...secretPlace(id)) : null
  core.db
    .insert(identityProviders)
    .values({ ...provider, id, clientSecret: sealed })
    .run()
  return id
}

export type ProviderChange = {
  [Key in keyof Omit<NewProvider, 'issuer' | 'clientId'>]?: NewProvider[Key] | undefined
}

/**
 * The address and the name of this app there cannot be changed: whoever is linked would then be
 * vouched for by somebody else.
 */
export async function changeProvider(
  core: Core,
  viewer: Viewer,
  id: string,
  { clientSecret, ...change }: ProviderChange,
): Promise<void> {
  const before = providerOf(core, id)
  const given = Object.fromEntries(
    Object.entries(change).filter(([, value]) => value !== undefined),
  ) as Partial<Provider>
  const next: Provider = { ...before, ...given }
  checkRoles(core, viewer, next)
  if (clientSecret !== undefined) {
    next.clientSecret = core.vault.seal(clientSecret, ...secretPlace(id))
  }
  const place = secretPlace(id)
  await connect(
    core,
    next,
    next.clientSecret ? core.vault.open(next.clientSecret, ...place) : undefined,
  )
  core.db.update(identityProviders).set(next).where(eq(identityProviders.id, id)).run()
  knownOf(core).delete(id)
}

/** Whoever has no other way in would stand before a closed door. */
function keepsAWayIn(core: Core, userId: string): void {
  const { db } = core
  const user = db.select().from(users).where(eq(users.id, userId)).get()
  const links = db.select().from(identities).where(eq(identities.userId, userId)).all()
  if (!user?.passwordHash && links.length < 2 && factorsOf(core, userId).passkeys === 0) {
    throw new Problem('conflict', { detail: 'last_way_in' })
  }
}

export function removeProvider(core: Core, id: string): void {
  providerOf(core, id)
  const linked = core.db.select().from(identities).where(eq(identities.providerId, id)).all()
  for (const { userId } of linked) keepsAWayIn(core, userId)
  core.db.delete(identityProviders).where(eq(identityProviders.id, id)).run()
  knownOf(core).delete(id)
}

export const listProviders = ({ db }: Core): IdentityProvider[] =>
  db
    .select()
    .from(identityProviders)
    .all()
    .map(({ clientSecret, ...provider }) => ({ ...provider, hasSecret: clientSecret !== null }))

/* Going there and coming back. */

export type Purpose = 'sign-in' | 'link' | 'proof'

interface Trip {
  providerId: string
  purpose: Purpose
  /** Who set out, for `link` and `proof`. */
  userId: string | undefined
  state: string
  nonce: string
  verifier: string
  until: number
}

/** Trips that have begun. Each comes back once, within ten minutes, to the same browser. */
const trips = new WeakMap<Core, Map<string, Trip>>()
const tripsOf = (core: Core) => {
  const map = trips.get(core) ?? new Map<string, Trip>()
  trips.set(core, map)
  return map
}

const returnAddress = ({ origin }: Core) => `${origin.origin}/sign-in/back`

/** Gives back where to go, and a token for this browser. */
export async function setOut(
  core: Core,
  { providerId, purpose, viewer }: { providerId: string; purpose: Purpose; viewer?: Viewer },
): Promise<{ url: string; token: string }> {
  const provider = providerOf(core, providerId)
  const config = await configOf(core, provider)
  const verifier = openid.randomPKCECodeVerifier()
  const trip = { state: openid.randomState(), nonce: openid.randomNonce(), verifier }
  const url = openid.buildAuthorizationUrl(config, {
    redirect_uri: returnAddress(core),
    scope: 'openid profile',
    code_challenge: await openid.calculatePKCECodeChallenge(verifier),
    code_challenge_method: 'S256',
    state: trip.state,
    nonce: trip.nonce,
    // "Sign in again" has to mean it: an open session at the provider is not enough.
    ...(purpose === 'proof' && { prompt: 'login', max_age: '0' }),
  })
  const open = tripsOf(core)
  const now = core.now().getTime()
  // Strangers can begin these. The oldest make room.
  for (const [token, { until }] of open) {
    if (until > now && open.size < 1000) break
    open.delete(token)
  }
  const token = randomBytes(32).toString('base64url')
  open.set(token, { ...trip, providerId, purpose, userId: viewer?.user.id, until: now + 600_000 })
  return { url: url.href, token }
}

interface Vouched {
  subject: string
  name: string
  groups: string[]
}

/** `groups`, or a path like `realm_access.roles`. */
function claim(claims: Record<string, unknown>, name: string): unknown {
  if (name in claims) return claims[name]
  return name
    .split('.')
    .reduce<unknown>(
      (value, part) =>
        typeof value === 'object' && value !== null
          ? (value as Record<string, unknown>)[part]
          : undefined,
      claims,
    )
}

async function askProvider(
  core: Core,
  provider: Provider,
  { state, nonce, verifier, purpose }: Trip,
  search: string,
): Promise<Vouched> {
  const config = await configOf(core, provider)
  try {
    const back = new URL(returnAddress(core))
    back.search = search
    const tokens = await openid.authorizationCodeGrant(config, back, {
      pkceCodeVerifier: verifier,
      expectedState: state,
      expectedNonce: nonce,
      idTokenExpected: true,
      // Ten minutes, as everywhere for "sign in again". Needs the time of the sign-in in the answer.
      ...(purpose === 'proof' && { maxAge: 600 }),
    })
    const sure = tokens.claims()
    if (!sure) throw new Problem('wrong')
    let claims: Record<string, unknown> = { ...sure }
    const { groupsClaim } = provider
    const isMissing = (name: string) => claim(claims, name) === undefined
    if (
      config.serverMetadata().userinfo_endpoint &&
      (isMissing('name') || (groupsClaim !== null && isMissing(groupsClaim)))
    ) {
      claims = { ...(await openid.fetchUserInfo(config, tokens.access_token, sure.sub)), ...claims }
    }
    const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 60) : '')
    const groups = groupsClaim === null ? undefined : claim(claims, groupsClaim)
    return {
      subject: sure.sub,
      name: text(claims.name) || text(claims.preferred_username) || text(claims.nickname),
      groups: Array.isArray(groups) ? groups.filter((one) => typeof one === 'string') : [],
    }
  } catch (error) {
    throw asProblem(error)
  }
}

/** The role the provider's groups give. Undefined: they say nothing. */
const roleFrom = ({ roleByGroup }: Provider, groups: readonly string[]): string | undefined =>
  roleByGroup.find(({ group }) => groups.includes(group))?.roleId

/** Follows the groups there: whoever left the group loses the role with the next sign-in. */
function followRole(core: Core, provider: Provider, userId: string, groups: string[]): void {
  const { db } = core
  const found = db
    .select({ user: users, role: roles })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, userId))
    .get()
  if (!found || found.role.base === 'owner' || provider.roleByGroup.length === 0) return
  const isTheirs = provider.roleByGroup.some(({ roleId }) => roleId === found.role.id)
  const next =
    roleFrom(provider, groups) ?? (isTheirs ? (provider.newPeopleRoleId ?? 'guest') : undefined)
  if (next !== undefined && next !== found.role.id) {
    db.update(users).set({ roleId: next }).where(eq(users.id, userId)).run()
  }
}

function newPerson(core: Core, provider: Provider, { subject, name, groups }: Vouched): string {
  const roleId = roleFrom(provider, groups) ?? provider.newPeopleRoleId
  if (provider.newPeopleRoleId === null || roleId === null) {
    throw new Problem('forbidden', { detail: 'unknown_person' })
  }
  const account = signInName(name)
  if (!account) throw new Problem('invalid', { detail: 'name' })
  const { db } = core
  // The same name is no proof of being the same person. They link the two while signed in.
  if (db.select().from(users).where(eq(users.name, account)).get()) {
    throw new Problem('conflict', { detail: 'name' })
  }
  const id = randomUUIDv7()
  const createdAt = core.now().toISOString()
  db.transaction((tx) => {
    tx.insert(users).values({ id, name: account, displayName: name, roleId, createdAt }).run()
    tx.insert(identities).values({ providerId: provider.id, subject, userId: id, createdAt }).run()
  })
  return id
}

/** Comes back with what the provider wrote into the address. Gives back the new session token. */
export async function comeBack(
  core: Core,
  visitor: Visitor,
  viewer: Viewer | undefined,
  { token, search }: { token: string | undefined; search: string },
): Promise<{ purpose: Purpose; session: string }> {
  const open = tripsOf(core)
  const trip = token === undefined ? undefined : open.get(token)
  if (token !== undefined) open.delete(token)
  if (!trip || trip.until < core.now().getTime()) throw new Problem('wrong')
  const { purpose, providerId } = trip
  // Somebody else sits at the same browser now.
  if (purpose !== 'sign-in' && viewer?.user.id !== trip.userId) throw new Problem('wrong')
  const provider = providerOf(core, providerId)
  const vouched = await askProvider(core, provider, trip, search)
  const { db } = core
  const identity = db
    .select()
    .from(identities)
    .where(and(eq(identities.providerId, providerId), eq(identities.subject, vouched.subject)))
    .get()

  if (purpose === 'sign-in' || !viewer) {
    const userId = identity?.userId ?? newPerson(core, provider, vouched)
    followRole(core, provider, userId, vouched.groups)
    return { purpose, session: signInWithSso(core, visitor, userId, provider.secondFactor) }
  }
  if (purpose === 'proof') {
    if (identity?.userId !== viewer.user.id) throw new Problem('wrong')
    const provenAt = core.now().toISOString()
    return { purpose, session: renewSession(core, viewer.session.id, { provenAt }) }
  }
  if (identity && identity.userId !== viewer.user.id) throw new Problem('conflict')
  db.insert(identities)
    .values({
      ...{ providerId, subject: vouched.subject, userId: viewer.user.id },
      createdAt: core.now().toISOString(),
    })
    .onConflictDoNothing()
    .run()
  return { purpose, session: renewSession(core, viewer.session.id) }
}

export function unlink(core: Core, userId: string, providerId: string): void {
  const own = and(eq(identities.providerId, providerId), eq(identities.userId, userId))
  if (!core.db.select().from(identities).where(own).get()) throw new Problem('not_found')
  keepsAWayIn(core, userId)
  core.db.delete(identities).where(own).run()
}
