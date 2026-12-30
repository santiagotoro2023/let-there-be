import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { brand } from '@let-there-be/shared'
import staticFiles from '@fastify/static'
import websocket from '@fastify/websocket'
import { sql } from 'drizzle-orm'
import {
  fastify,
  LogController,
  type FastifyBaseLogger,
  type FastifyError,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify'
import { SetupCode, hasPeople, seedRoles } from '../core/accounts.ts'
import type { Actions } from '../core/actions.ts'
import type { Apps } from '../core/apps.ts'
import type { Chats } from '../core/chats.ts'
import type { Consoles } from '../core/consoles.ts'
import type { Helper } from '../core/helper.ts'
import type { Hosts } from '../core/hosts.ts'
import type { PlaceInput } from '../core/placing.ts'
import type { Core } from '../core/core.ts'
import type { TaskKind, Tasks } from '../core/tasks.ts'
import type { Updates } from '../core/updates.ts'
import type { Certificate } from './certificate.ts'
import { activityRoutes } from './routes/activity.ts'
import { alertRoutes } from './routes/alerts.ts'
import { appRoutes } from './routes/apps.ts'
import { backupRoutes, type Restorer } from './routes/backups.ts'
import { catalogueRoutes } from './routes/catalogue.ts'
import { chatRoutes } from './routes/chats.ts'
import { helperRoutes } from './routes/helper.ts'
import { hostRoutes } from './routes/hosts.ts'
import { confirmationRoutes } from './routes/confirmations.ts'
import { consoleRoutes } from './routes/consoles.ts'
import { liveRoute } from './routes/live.ts'
import { ownAccountRoutes } from './routes/me.ts'
import { networkRoutes } from './routes/networks.ts'
import { preferenceRoutes } from './routes/preferences.ts'
import { peopleRoutes } from './routes/people.ts'
import { sessionRoutes } from './routes/session.ts'
import { ssoRoutes } from './routes/sso.ts'
import { taskRoutes } from './routes/tasks.ts'
import { updateRoutes } from './routes/updates.ts'
import { uploadRoutes } from './routes/uploads.ts'
import { cookieNames, recognise } from './access.ts'
import { isOwnOrigin, pageWith, securityHeaders } from './headers.ts'
import { withoutSecrets } from '../log.ts'
import { Problem } from '../problem.ts'

export interface AppOptions {
  core: Core
  tasks: Tasks
  apps: Apps
  actions: Actions
  chats: Chats
  consoles: Consoles
  helper: Helper
  hosts: Hosts
  placing: TaskKind<PlaceInput>
  restorer: Restorer
  updates: Updates
  trustedProxies: readonly string[]
  /** Without one it speaks plain HTTP, and its cookies allow that: only for development. */
  certificate?: Certificate
  /** The folder with the built pages. */
  web?: string
  /** An answer that is not as promised is an error, not only a line in the log. */
  strict?: boolean
}

const reads = new Set(['GET', 'HEAD', 'OPTIONS'])

function asProblem(error: unknown): Problem {
  if (error instanceof Problem) return error
  // Fastify's own: broken JSON, too large, wrong type of content.
  const { statusCode } = error as Partial<FastifyError>
  if (statusCode && statusCode >= 400 && statusCode < 500) return new Problem('invalid')
  return new Problem('internal', {}, { cause: error })
}

export async function createApp({
  core,
  tasks,
  apps,
  actions,
  chats,
  consoles,
  helper,
  hosts,
  placing,
  restorer,
  updates,
  trustedProxies,
  certificate,
  web,
  strict,
}: AppOptions) {
  const { db, log, origin: ownOrigin } = core
  const loggerInstance: FastifyBaseLogger = log
  const app: FastifyInstance = fastify({
    loggerInstance,
    logController: new LogController({ disableRequestLogging: true }),
    trustProxy: trustedProxies.length > 0 ? [...trustedProxies] : false,
    https: certificate ? { ...certificate, minVersion: 'TLSv1.2' } : null,
  })

  // Fastify could also add routes past addRoute. Those would be open to everybody without a word.
  app.addHook('onRoute', ({ url, config: own }) => {
    if (url.startsWith('/api') && !(own as { access?: unknown } | undefined)?.access) {
      throw new Error(`${url} does not say who may call it`)
    }
  })

  // Nobody types more at once. Pasted texts come in parts.
  await app.register(websocket, { options: { maxPayload: 256 * 1024 } })

  const cookies = cookieNames(ownOrigin.protocol === 'https:')
  const identify = recognise(core, trustedProxies, cookies)
  app.decorate('apiRoutes', [])
  app.decorate('confirmable', new Map())
  app.decorateRequest('viewer')
  app.decorateRequest('lookAgain')
  app.addHook('onRequest', async (request, reply) => {
    reply.headers(securityHeaders(ownOrigin, request.headers.host))
    if (request.url === '/healthz') return
    identify(request)
    if (reads.has(request.method)) return
    const { origin, host } = request.headers
    const marked = request.headers['x-requested-with'] === brand.id
    if (!marked || !isOwnOrigin(origin, ownOrigin, host)) throw new Problem('forbidden')
  })

  app.addHook('onResponse', async (request, reply) => {
    // Without what follows the "?", where an invitation or a sign-in code may stand.
    const path = request.url.split('?', 1)[0]
    const line = {
      method: request.method,
      path,
      status: reply.statusCode,
      ms: Math.round(reply.elapsedTime),
    }
    if (path !== '/healthz') request.log.debug(line, 'request')
  })

  app.setErrorHandler((error, request, reply) => {
    const problem = asProblem(error)
    if (problem.body.code === 'internal') request.log.error({ err: error }, 'request failed')
    if (problem.body.retryAfterMs !== undefined) {
      reply.header('retry-after', Math.ceil(problem.body.retryAfterMs / 1000))
    }
    const body = withoutSecrets(problem.body)
    return reply.code(problem.status).header('cache-control', 'no-store').send(body)
  })

  app.get('/healthz', (_request, reply) => {
    try {
      db.get(sql`select 1`)
      return reply.send()
    } catch {
      return reply.code(503).send()
    }
  })

  seedRoles(core)
  const setupCode = new SetupCode()
  if (!hasPeople(core)) {
    // The one secret that belongs into the log: whoever can read it has installed the app.
    log.info(`Open ${ownOrigin.origin} and enter this setup code: ${setupCode.code}`)
  }
  const routes = { app, core, strict: strict ?? false }
  sessionRoutes(routes, { cookies, setupCode })
  ownAccountRoutes(routes, { cookies })
  peopleRoutes(routes, { cookies, apps })
  preferenceRoutes(routes)
  uploadRoutes(routes)
  ssoRoutes(routes, { cookies })
  networkRoutes(routes, trustedProxies)
  activityRoutes(routes)
  confirmationRoutes(routes, actions)
  liveRoute(routes)
  taskRoutes(routes, tasks)
  backupRoutes(routes, tasks, restorer)
  updateRoutes(routes, updates)
  alertRoutes(routes)
  catalogueRoutes(routes)
  appRoutes(routes, apps, actions)
  chatRoutes(routes, chats)
  helperRoutes(routes, { helper, chats, actions })
  hostRoutes(routes, { core, hosts, placing, tasks })
  consoleRoutes(routes, consoles)

  if (web) {
    await app.register(staticFiles, {
      root: web,
      preCompressed: true,
      wildcard: false,
      cacheControl: false,
      index: false,
      globIgnore: ['index.html*'],
      setHeaders: (reply, path) => {
        // Files in assets/ carry a hash in their name. A new version has new names.
        const forever = path.includes('/assets/')
        void reply.header(
          'cache-control',
          forever ? 'public, max-age=31536000, immutable' : 'no-cache',
        )
      },
    })
  }

  const html = web && readFileSync(join(web, 'index.html'), 'utf8')
  /** Comes with the frames that this person may see, so it is kept nowhere. */
  const sendPage = (request: FastifyRequest, reply: FastifyReply, page: string) => {
    const frames = apps.framesFor(request.viewer, request.headers.host)
    const { body, policy } = pageWith(page, frames)
    return reply
      .type('text/html; charset=utf-8')
      .header('cache-control', 'no-store')
      .header('content-security-policy', policy)
      .send(body)
  }
  if (html) app.get('/', (request, reply) => sendPage(request, reply, html))

  app.setNotFoundHandler((request, reply) => {
    const isPage = request.method === 'GET' && request.headers.accept?.includes('text/html')
    // Every other address belongs to the pages, which say themselves if there is nothing.
    if (html && isPage && !request.url.startsWith('/api/')) return sendPage(request, reply, html)
    throw new Problem('not_found')
  })

  return app
}
