import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { z } from 'zod'
import type { Visitor } from '../core/accounts.ts'
import type { Core } from '../core/core.ts'
import type { Viewer } from '../core/sessions.ts'
import { Problem } from '../problem.ts'
import { authorise, type Access } from './access.ts'

type Input<Schema> = Schema extends z.ZodType ? z.output<Schema> : undefined

export interface Route<
  Who extends Access,
  Params extends z.ZodType | undefined,
  Query extends z.ZodType | undefined,
  Body extends z.ZodType | undefined,
  Reply extends z.ZodType,
> {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  path: `/api/${string}`
  access: Who
  /** Needs a sign-in younger than ten minutes (docs/SECURITY.md section 5). */
  fresh?: boolean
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
  app.route({
    method: route.method,
    url: route.path,
    config: { access: route.access, fresh: route.fresh ?? false },
    // Before the body is read: strangers do not get to send anything.
    onRequest: (request, _reply, done) => {
      authorise(core, request, route.access, route.fresh)
      done()
    },
    handler: async (request, reply) => {
      const answer = await route.handle({
        params: read(route.params, request.params) as Input<Params>,
        query: read(route.query, request.query) as Input<Query>,
        body: read(route.body, request.body) as Input<Body>,
        visitor: request.visitor,
        viewer: request.viewer as Who extends 'anyone' ? Viewer | undefined : Viewer,
        request,
        reply,
      })
      const checked = route.reply.safeParse(answer)
      void reply.header('cache-control', 'no-store')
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
