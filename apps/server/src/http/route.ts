import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import {
  confirmationHeader,
  type AppActivity,
  type OwnActivity,
  type OwnConfirmable,
} from '@let-there-be/shared'
import type { z } from 'zod'
import type { Visitor } from '../core/accounts.ts'
import { record, type Details } from '../core/activity.ts'
import { useToken } from '../core/confirm.ts'
import type { Core } from '../core/core.ts'
import { publish } from '../core/events.ts'
import { administrates, type Viewer } from '../core/sessions.ts'
import { Problem } from '../problem.ts'
import { authorise, mayDoLevel, type Access } from './access.ts'

type Input<Schema> = Schema extends z.ZodType ? z.output<Schema> : undefined

/** What the activity log says. */
export interface Logged {
  kind: OwnActivity | AppActivity
  /** If it is about one. Only who may see that app reads the entry. */
  app?: string | undefined
  thing?: string | undefined
  details?: Details | undefined
  /** The model whose proposal somebody carries out. */
  proposedBy?: string | undefined
}

/** What a route demands before it does something that is not easily taken back. */
interface Demand<Params extends z.ZodType | undefined, Body extends z.ZodType | undefined> {
  action: OwnConfirmable
  /** 2: a dialog. 3: the name typed as well, and a sign-in younger than ten minutes. */
  level: 2 | 3
  /** Which one it is about. Undefined: this request is harmless and needs no confirmation. */
  object: (input: { params: Input<Params>; body: Input<Body> }) => string | undefined
  /** What has to be typed for level 3. */
  nameOf: (object: string, viewer: Viewer) => string | undefined
}

/** What `POST /api/confirmations` has to know about it. */
export type Confirmable = Pick<Demand<undefined, undefined>, 'level' | 'nameOf'> & {
  access: Access
  fresh: boolean
}

interface Common<
  Who extends Access,
  Params extends z.ZodType | undefined,
  Query extends z.ZodType | undefined,
  Body extends z.ZodType | undefined,
  Reply extends z.ZodType,
> {
  path: `/api/${string}`
  access: Who
  /** Needs a sign-in younger than ten minutes (docs/SECURITY.md section 5). */
  fresh?: boolean
  /** In bytes. Without it, what Fastify allows: 1 MB. */
  bodyLimit?: number
  params?: Params
  query?: Query
  body?: Body
  reply: Reply
  handle: (input: {
    params: Input<Params>
    query: Input<Query>
    body: Input<Body>
    visitor: Visitor
    /** Everybody who is not `anyone` is somebody. */
    viewer: Who extends 'anyone' ? Viewer | undefined : Viewer
    request: FastifyRequest
    /** For cookies. The answer itself is what the function gives back. */
    reply: FastifyReply
  }) => z.input<Reply> | Promise<z.input<Reply>>
}

function read<Schema extends z.ZodType | undefined>(schema: Schema, value: unknown): Input<Schema> {
  if (!schema) return undefined as Input<Schema>
  const result = schema.safeParse(value)
  if (result.success) return result.data as Input<Schema>
  // Only where, never what: the value may be a password.
  throw new Problem('invalid', { detail: result.error.issues[0]?.path.join('.') ?? '' })
}

/**
 * A route that writes has to say what the activity log will say. `false` is for those that change
 * nothing yet, and for sign-ins, which know only afterwards who it was. A function is asked before
 * anything happens, while what is about to be deleted still has a name.
 */
type Writes<
  Params extends z.ZodType | undefined,
  Query extends z.ZodType | undefined,
  Body extends z.ZodType | undefined,
> =
  | { method: 'GET' }
  | {
      method: 'POST' | 'PATCH' | 'DELETE'
      log:
        | false
        | OwnActivity
        | ((input: {
            params: Input<Params>
            query: Input<Query>
            body: Input<Body>
            viewer: Viewer
          }) => Logged | Promise<Logged>)
      confirm?: Demand<Params, Body>
    }

export type Route<
  Who extends Access,
  Params extends z.ZodType | undefined,
  Query extends z.ZodType | undefined,
  Body extends z.ZodType | undefined,
  Reply extends z.ZodType,
> = Common<Who, Params, Query, Body, Reply> & Writes<Params, Query, Body>

/** What is changed under one path and shown under another. */
const shownUnder: Readonly<Record<string, string>> = {
  invitations: 'people',
  groups: 'roles',
  grants: 'roles',
}

/** The only way to add something under /api. Checks what comes in and what goes out. */
export function addRoute<
  const Who extends Access,
  Reply extends z.ZodType,
  Params extends z.ZodType | undefined = undefined,
  Query extends z.ZodType | undefined = undefined,
  Body extends z.ZodType | undefined = undefined,
>(
  { app, core, strict }: { app: FastifyInstance; core: Core; strict: boolean },
  route: Route<Who, Params, Query, Body, Reply>,
) {
  app.apiRoutes.push(`${route.method} ${route.path}`)
  const { access, fresh = false } = route
  const demand = route.method === 'GET' ? undefined : route.confirm
  if (demand) {
    const { action, level, nameOf } = demand
    if (level === 3 && !fresh) throw new Error(`${action} is level 3 and has to be fresh`)
    app.confirmable.set(action, { level, nameOf, access, fresh })
  }
  app.route({
    method: route.method,
    url: route.path,
    config: { access, fresh },
    ...(route.bodyLimit && { bodyLimit: route.bodyLimit }),
    // Before the body is read: strangers do not get to send anything.
    onRequest: (request, _reply, done) => {
      authorise(core, request, access, fresh)
      done()
    },
    handler: async (request, reply) => {
      const { visitor, viewer } = request
      const params = read(route.params, request.params) as Input<Params>
      const query = read(route.query, request.query) as Input<Query>
      const body = read(route.body, request.body) as Input<Body>
      const log = route.method === 'GET' ? false : route.log
      const describe = typeof log === 'string' ? () => ({ kind: log }) : log
      const said = viewer && describe ? await describe({ params, query, body, viewer }) : undefined
      const write = (problem?: Problem) => {
        if (!said || !viewer) return
        record(core, {
          ...said,
          // Not `viewer.user`, who may be somebody an admin is looking as.
          userId: viewer.session.userId,
          from: visitor.zone,
          address: visitor.address,
          problem: problem?.body.code,
        })
      }
      let answer: z.input<Reply>
      try {
        const object = demand?.object({ params, body })
        if (demand && viewer && object !== undefined) {
          // Again: they may have confirmed it at home and be somewhere else by now.
          mayDoLevel(core, viewer, demand.level)
          const token = request.headers[confirmationHeader]
          useToken(core, viewer, token, { action: demand.action, object })
        }
        answer = await route.handle({
          params,
          query,
          body,
          visitor,
          viewer: viewer as Who extends 'anyone' ? Viewer | undefined : Viewer,
          request,
          reply,
        })
      } catch (error) {
        write(error instanceof Problem ? error : new Problem('internal'))
        throw error
      }
      write()
      if (route.method !== 'GET' && (access === 'admin' || access === 'owner')) {
        const [, , part = ''] = route.path.split('/')
        publish(core, [`/${shownUnder[part] ?? part}`], (other) => administrates(core, other))
        // What somebody may do has perhaps changed with it. Their pages ask who they are now.
        publish(core, ['/session', '/apps'], () => true)
      }
      const checked = route.reply.safeParse(answer)
      // Unless the route knows better.
      if (!reply.hasHeader('cache-control')) void reply.header('cache-control', 'no-store')
      if (checked.success) return reply.send(checked.data)
      if (strict)
        throw new Error(`${route.path} answered something else than it promises`, {
          cause: checked.error,
        })
      request.log.warn({ route: route.path, issues: checked.error.issues }, 'unexpected answer')
      return reply.send(answer)
    },
  })
}

export type Routes = Parameters<typeof addRoute>[0]
