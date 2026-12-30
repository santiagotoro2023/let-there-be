import { builtInRoles } from '@let-there-be/shared'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createSession } from '../core/sessions.ts'
import { users } from '../db/schema.ts'
import {
  addPerson,
  startTestServer,
  stayHere,
  type Browser,
  type TestServer,
} from '../testing/server.ts'

/**
 * Who gets through to every route (docs/SECURITY.md section 4). Written by hand and on purpose not
 * taken from the routes themselves: a slip there would otherwise be right here as well. A route
 * that is missing here fails the test.
 */
const all = ['nobody', 'removed', ...builtInRoles] as const
type Who = (typeof all)[number]
const everyone: readonly Who[] = all
const people: readonly Who[] = builtInRoles
const admins: readonly Who[] = ['owner', 'admin']

const table: Record<string, readonly Who[]> = {
  'GET /api/session': everyone,
  'POST /api/session': everyone,
  'DELETE /api/session': everyone,
  'POST /api/session/code': [],
  'POST /api/session/passkey/question': everyone,
  'POST /api/session/passkey': everyone,
  'POST /api/session/proof': people,
  'GET /api/setup': everyone,
  'POST /api/setup/code': everyone,
  'POST /api/setup/owner': everyone,
  'POST /api/invitation': everyone,
  'POST /api/invitation/accept': everyone,
  'GET /api/me/factors': people,
  'POST /api/me/passkeys/question': people,
  'POST /api/me/passkeys': people,
  'PATCH /api/me/passkeys/:id': people,
  'DELETE /api/me/passkeys/:id': people,
  'POST /api/me/app': people,
  'POST /api/me/app/code': people,
  'DELETE /api/me/app': people,
  'POST /api/me/recovery-codes': people,
  'POST /api/me/enrolled': people,
  'POST /api/me/password': people,
  'GET /api/me/sessions': people,
  'DELETE /api/me/sessions/:id': people,
  'DELETE /api/me/sessions': people,
  'PATCH /api/me/preferences': people,
  'POST /api/me/preferences/undo': people,
  'POST /api/me/preferences/check': people,
  'POST /api/me/toured': people,
  'GET /api/me/uploads': people,
  'POST /api/me/uploads': people,
  'DELETE /api/me/uploads/:id': people,
  'GET /api/uploads/:id': people,
  'GET /api/defaults': admins,
  'PATCH /api/defaults': admins,
  'GET /api/sso': everyone,
  'POST /api/sso/sign-in': everyone,
  'POST /api/sso/back': everyone,
  'POST /api/sso/proof': people,
  'POST /api/sso/link': people,
  'GET /api/me/links': people,
  'DELETE /api/me/links/:id': people,
  'GET /api/identity-providers': admins,
  'POST /api/identity-providers': admins,
  'PATCH /api/identity-providers/:id': admins,
  'DELETE /api/identity-providers/:id': admins,
  'POST /api/certificate': admins,
  'GET /api/networks': admins,
  'GET /api/networks/checks': admins,
  'PATCH /api/networks/ranges': admins,
  'PATCH /api/networks/zones/:zone': ['owner'],
  'POST /api/confirmations': people,
  'GET /api/catalogue': admins,
  'GET /api/apps': people,
  'POST /api/apps/check': admins,
  'POST /api/apps': admins,
  'GET /api/apps/:id/settings': admins,
  // Who may do what in an app is decided behind it, for each app (actions.test.ts).
  'GET /api/apps/:id/reads/:read': people,
  'POST /api/apps/:id/reads/:read': people,
  'POST /api/apps/:id/actions/:action': people,
  'POST /api/apps/:id/files/:action': people,
  // Behind them it is decided the same way (consoles.test.ts).
  'POST /api/apps/:id/consoles/:console': people,
  'GET /api/consoles/:token': people,
  // Whose chat it is decides behind it (chats.test.ts).
  'GET /api/apps/:id/chats': people,
  'POST /api/apps/:id/chats': people,
  'GET /api/chats/:id': people,
  'PATCH /api/chats/:id': people,
  'DELETE /api/chats/:id': people,
  'POST /api/chats/:id/restore': people,
  'POST /api/chats/:id/messages': people,
  'POST /api/chats/:id/stop': people,
  'GET /api/chats/:id/live': people,
  // For whom the helper is decides behind it (helper.test.ts).
  'GET /api/helper/chats': people,
  'POST /api/helper/chats': people,
  'POST /api/chats/:id/proposals/:step/run': people,
  'POST /api/chats/:id/proposals/:step/cancel': people,
  'GET /api/helper': admins,
  'PATCH /api/helper': admins,
  'POST /api/hosts/pairings': admins,
  'POST /api/hosts/places': admins,
  'POST /api/hosts/free-address': admins,
  'GET /api/hosts/pairings/:id': admins,
  // Called by a host that has nothing but the code in the address (hosts.test.ts).
  'GET /api/hosts/pairings/:id/script': everyone,
  // As with the script, the code in the line is the key. The program holds no secret.
  'GET /api/hosts/pairings/:id/agent-:arch': everyone,
  'POST /api/hosts/pairings/:id': everyone,
  'POST /api/helper/trials': admins,
  'PATCH /api/apps/:id': admins,
  'DELETE /api/apps/:id': admins,
  'GET /api/events': people,
  'GET /api/tasks': people,
  'GET /api/tasks/:id': people,
  // Whose task it is and what it does decides, for each one (actions.test.ts).
  'POST /api/tasks/:id/repeat': people,
  'DELETE /api/tasks/:id': people,
  'GET /api/backups': admins,
  'POST /api/backups': admins,
  'DELETE /api/backups/:id': admins,
  'POST /api/backups/:id/restore': ['owner'],
  'GET /api/updates': admins,
  'PATCH /api/updates': admins,
  'POST /api/updates/look': admins,
  'POST /api/updates/:id/install': ['owner'],
  'GET /api/alerts': people,
  'POST /api/alerts/:id/mute': people,
  'DELETE /api/alerts/:id/mute': people,
  'GET /api/activity': people,
  'GET /api/activity/choices': people,
  'GET /api/people': admins,
  'PATCH /api/people/:id': admins,
  'DELETE /api/people/:id': admins,
  'DELETE /api/people/:id/factors': admins,
  'POST /api/people/:id/way-back': admins,
  'GET /api/people/:id/sessions': admins,
  'DELETE /api/people/:id/sessions/:session': admins,
  'POST /api/invitations': admins,
  'DELETE /api/invitations/:id': admins,
  'GET /api/roles': admins,
  'POST /api/roles': admins,
  'PATCH /api/roles/:id': admins,
  'DELETE /api/roles/:id': admins,
  'POST /api/groups': admins,
  'DELETE /api/groups/:id': admins,
  'POST /api/grants': admins,
  'DELETE /api/grants/:id': admins,
}

/** Ask for a new sign-in after ten minutes (docs/SECURITY.md section 5). */
const fresh = new Set([
  'POST /api/me/passkeys/question',
  'POST /api/me/passkeys',
  'DELETE /api/me/passkeys/:id',
  'POST /api/me/app',
  'POST /api/me/app/code',
  'DELETE /api/me/app',
  'POST /api/me/recovery-codes',
  'POST /api/me/password',
  'POST /api/sso/link',
  'DELETE /api/me/links/:id',
  'POST /api/identity-providers',
  'POST /api/hosts/pairings',
  'POST /api/hosts/places',
  'PATCH /api/identity-providers/:id',
  'DELETE /api/identity-providers/:id',
  'DELETE /api/apps/:id',
  'PATCH /api/networks/ranges',
  'PATCH /api/networks/zones/:zone',
  'DELETE /api/people/:id',
  'DELETE /api/people/:id/factors',
  'POST /api/people/:id/way-back',
  'DELETE /api/backups/:id',
  'POST /api/backups/:id/restore',
  'POST /api/updates/:id/install',
])

/** Do nothing without a dialog that was confirmed (docs/SECURITY.md section 7). */
const confirmed = new Set([
  'DELETE /api/apps/:id',
  'DELETE /api/people/:id',
  'DELETE /api/people/:id/factors',
  'DELETE /api/identity-providers/:id',
  'DELETE /api/tasks/:id',
  'DELETE /api/backups/:id',
  'POST /api/backups/:id/restore',
  'POST /api/updates/:id/install',
])

let server: TestServer
const ids = {} as Record<Who, string>

beforeAll(async () => {
  server = await startTestServer()
  stayHere(server)
  for (const who of all) {
    if (who !== 'nobody') {
      ids[who] = await addPerson(server, who, who === 'removed' ? 'admin' : who)
    }
  }
})
afterAll(async () => {
  await server.close()
})

/** Signed in as that kind of person, a moment ago. */
function browserOf(who: Who): Browser {
  const browser = server.browser()
  if (who === 'nobody') return browser
  const { db } = server.core
  const token = createSession(server.core, {
    ...{ userId: ids[who], stage: 'full', method: 'passkey' },
    ...{ device: '', address: '', zone: 'home' },
  })
  browser.cookies.set('__Host-let-there-be', token)
  // Their session still runs when somebody takes their account away.
  if (who === 'removed') {
    db.update(users).set({ state: 'blocked' }).where(eq(users.id, ids.removed)).run()
  }
  return browser
}

/** Calls it with nothing in it: whoever gets through hears that something is missing. */
function call(browser: Browser, route: string) {
  const [method = '', path = ''] = route.split(' ')
  const url = path.replace(/:(id|zone|read|action|console|token)/g, 'nothing')
  if (method === 'GET') return browser.get(url)
  if (method === 'DELETE') return browser.delete(url)
  return method === 'POST' ? browser.post(url) : browser.patch(url, {})
}

describe('SECURITY 4: the table of rights', () => {
  it('has a line for every route, and no others', () => {
    expect([...server.app.apiRoutes].sort()).toEqual(Object.keys(table).sort())
  })

  it.each(Object.entries(table))('%s', async (route, allowed) => {
    const through = []
    for (const who of all) {
      const { status, body } = await call(browserOf(who), route)
      expect(status, `${route} as ${who}`).toBeLessThan(500)
      const unconfirmed = (body as { detail?: string }).detail === 'unconfirmed'
      if (unconfirmed) expect(confirmed).toContain(route)
      const refused = status === 401 || (status === 403 && !unconfirmed)
      // Only for those who owe the code: everybody here has given it already.
      const pointless = route === 'POST /api/session/code' && status === 409
      if (!refused && !pointless) through.push(who)
      // A refusal says nothing about what lies behind.
      if (refused) expect(body).toEqual({ code: status === 401 ? 'signed_out' : 'forbidden' })
    }
    expect(through).toEqual(all.filter((who) => allowed.includes(who)))
  })

  it.each([...confirmed])('%s without a dialog', async (route) => {
    const { body } = await call(browserOf('owner'), route)
    expect(body).toEqual({ code: 'forbidden', detail: 'unconfirmed' })
  })

  it.each(Object.keys(table))('%s after ten minutes', async (route) => {
    const browser = browserOf('owner')
    server.wait({ minutes: 11 })
    const { body } = await call(browser, route)
    const asks = (body as { detail?: string }).detail === 'sign_in_again'
    expect(asks).toBe(fresh.has(route))
  })
})
