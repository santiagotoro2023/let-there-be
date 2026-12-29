import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { z } from 'zod'
import { Problem } from './problem.ts'

/**
 * Who may call a route. There is no default, so a route without it does not compile
 * (docs/SECURITY.md section 4).
 */
export type Access = 'anyone'

declare module 'fastify' {
  interface FastifyContextConfig {
    access?: Access
  }
}

type Input<Schema> = Schema extends z.ZodType ? z.output<Schema> : undefined

export interface Route<
  Params extends z.ZodType | undefined,
  Query extends z.ZodType | undefined,
  Body extends z.ZodType | undefined,
  Reply extends z.ZodType,
> {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  path: `/api/${string}`
  access: Access
  params?: Params
  query?: Query
  body?: Body
  reply: Reply
  handle: (input: {
    params: Input<Params>
    query: Input<Query>
    body: Input<Body>
    request: FastifyRequest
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
  Reply extends z.ZodType,
  Params extends z.ZodType | undefined = undefined,
  Query extends z.ZodType | undefined = undefined,
  Body extends z.ZodType | undefined = undefined,
>(app: FastifyInstance, route: Route<Params, Query, Body, Reply>, strict: boolean) {
  app.route({
    method: route.method,
    url: route.path,
    config: { access: route.access },
    handler: async (request, reply) => {
      const answer = await route.handle({
        params: read(route.params, request.params) as Input<Params>,
        query: read(route.query, request.query) as Input<Query>,
        body: read(route.body, request.body) as Input<Body>,
        request,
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
