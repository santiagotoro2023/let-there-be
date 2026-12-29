import { idleHeader } from '@let-there-be/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { getSetting, networkSettings } from '../core/settings.ts'
import type { Core } from '../core/core.ts'
import { viewAs } from '../core/people.ts'
import { findSession, isFresh, longestDays, type Viewer } from '../core/sessions.ts'
import { plainAddress, zoneOf, type Caller } from '../core/zones.ts'
import type { Visitor } from '../core/accounts.ts'
import { Problem } from '../problem.ts'
import { dockerBridge } from './bridge.ts'
import type { Confirmable } from './route.ts'

/**
 * Who may call a route. There is no default, so a route without it does not compile
 * (docs/SECURITY.md section 4).
 *
 * - `anyone`: also without a session
 * - `code`: has given name and password, owes the second factor
 * - `enrolling`: signed in, or has to set up a second factor first
 * - `person`: signed in
 * - `admin`, `owner`: administration, and only from networks where that is allowed
 */
export const accesses = ['anyone', 'code', 'enrolling', 'person', 'admin', 'owner'] as const
export type Access = (typeof accesses)[number]

declare module 'fastify' {
  interface FastifyContextConfig {
    access?: Access
    /** Needs a sign-in younger than ten minutes. */
    fresh?: boolean
  }
  interface FastifyInstance {
    /** Every route under /api. A test compares it with the table of rights. */
    apiRoutes: string[]
    /** What has to be confirmed first, by the name of the action. */
    confirmable: Map<string, Confirmable>
  }
  interface FastifyRequest {
    visitor: Visitor
    /** How the connection came in. Only the settings of the networks care. */
    caller: Caller
    viewer: Viewer | undefined
    /** Who it is by now, for an answer that takes hours. */
    lookAgain: () => Viewer | undefined
  }
}

export interface Cookies {
  session: string
  setup: string
  /** For the way to a sign-in provider and back. */
  trip: string
}

/** The names. The prefix makes browsers insist on HTTPS, this host and no other path. */
export const cookieNames = (secure: boolean): Cookies => {
  const prefix = secure ? '__Host-' : ''
  return {
    session: `${prefix}let-there-be`,
    setup: `${prefix}let-there-be-setup`,
    trip: `${prefix}let-there-be-trip`,
  }
}

export function readCookie(request: FastifyRequest, name: string): string | undefined {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=')
    if (part.slice(0, at).trim() === name) return part.slice(at + 1).trim()
  }
  return undefined
}

/** Without a value it is taken away. */
export function writeCookie(reply: FastifyReply, name: string, value: string | undefined): void {
  const life = value === undefined ? 0 : longestDays * 24 * 60 * 60
  const secure = name.startsWith('__Host-') ? '; Secure' : ''
  void reply.header(
    'set-cookie',
    `${name}=${value ?? ''}; Path=/; Max-Age=${String(life)}; HttpOnly; SameSite=Strict${secure}`,
  )
}

const proxyHeaders = ['x-forwarded-for', 'x-real-ip', 'forwarded', 'via'] as const

/** Finds out who calls and from where, before anything else happens. */
export function recognise(core: Core, proxies: readonly string[], cookies: Cookies) {
  const bridge = dockerBridge()
  if (bridge) {
    core.log.warn(
      { bridge },
      'Docker can hide who calls. Visitors with this address count as from the internet. Use "network_mode: host", as in deploy/compose.yaml',
    )
  }
  return (request: FastifyRequest): void => {
    const { ranges, ...rules } = getSetting(core, networkSettings)
    const caller = {
      peer: request.socket.remoteAddress ?? '',
      client: request.ip,
      forwarded: proxyHeaders.some((name) => request.headers[name] !== undefined),
      bridge,
    }
    const zone = zoneOf(caller, proxies, ranges)
    // From the internet only through the proxy that belongs to us. The port of this app itself is the
    // emergency entrance, for whoever is at home or comes through the VPN.
    const isIntroduced = caller.forwarded && proxies.includes(plainAddress(caller.peer))
    const isOpen = rules[zone].open && (zone !== 'internet' || isIntroduced)
    if (!isOpen) throw new Problem('forbidden', { detail: 'network' })
    const device = request.headers['user-agent'] ?? ''
    request.visitor = { address: caller.client, device, zone }
    request.caller = { ...caller, peer: plainAddress(caller.peer) }
    const token = readCookie(request, cookies.session)
    const as = request.headers['x-view-as']
    const look = (touch: boolean) => {
      const viewer = token ? findSession(core, token, zone, touch) : undefined
      return viewer && typeof as === 'string' ? viewAs(core, viewer, as) : viewer
    }
    request.viewer = look(request.headers[idleHeader] === undefined)
    request.lookAgain = () => look(false)
  }
}

/** Level 3, such as deleting somebody: only from networks where that is allowed (D42). */
export function mayDoLevel(core: Core, { zone }: Viewer, level: 2 | 3): void {
  if (level === 3 && !getSetting(core, networkSettings)[zone].dangerous) {
    throw new Problem('forbidden', { detail: 'network' })
  }
}

/** Something that cannot be taken back wants to know that it is really them, now. */
export function mustBeFresh(core: Core, viewer: Viewer): void {
  if (!isFresh(core, viewer)) throw new Problem('forbidden', { detail: 'sign_in_again' })
}

/** The one place where a route's demand is checked. */
export function authorise(core: Core, request: FastifyRequest, access: Access, fresh = false) {
  if (access === 'anyone') return
  const { viewer } = request
  if (!viewer) throw new Problem('signed_out')
  const { stage } = viewer.session
  if (access === 'code') {
    if (stage !== 'code') throw new Problem('conflict')
    return
  }
  if (viewer.viewingAs && request.method !== 'GET' && request.routeOptions.url !== '/api/session') {
    throw new Problem('forbidden', { detail: 'viewing_as' })
  }
  if (stage === 'code') throw new Problem('signed_out')
  if (stage === 'factor' && access !== 'enrolling') {
    throw new Problem('forbidden', { detail: 'second_factor' })
  }
  if (access === 'admin' || access === 'owner') {
    const { base } = viewer.role
    if (base !== 'owner' && (access === 'owner' || base !== 'admin')) throw new Problem('forbidden')
    if (!getSetting(core, networkSettings)[viewer.zone].administration) {
      throw new Problem('forbidden', { detail: 'network' })
    }
  }
  if (fresh) mustBeFresh(core, viewer)
}
