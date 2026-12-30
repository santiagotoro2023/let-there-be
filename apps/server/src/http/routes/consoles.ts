import { consoleSize, openedConsole } from '@let-there-be/shared'
import type { RawData, WebSocket } from 'ws'
import { z } from 'zod'
import type { Consoles } from '../../core/consoles.ts'
import { Problem } from '../../problem.ts'
import { authorise } from '../access.ts'
import { isOwnOrigin } from '../headers.ts'
import { addRoute, type Routes } from '../route.ts'

/** Whether somebody may still sit there is asked again so often. */
const lookMs = 5000
/** A browser that takes nothing any more is cut off, before it fills our memory. */
const mostWaiting = 16 * 1024 * 1024
/** Numbers of our own, from the range that is free for them. */
const closed = { over: 1000, gone: 4404, forbidden: 4403, slow: 4408 } as const

const bytes = (data: RawData): Uint8Array =>
  Array.isArray(data) ? Buffer.concat(data) : new Uint8Array(data)

export function consoleRoutes(routes: Routes, consoles: Consoles): void {
  const { app, core } = routes
  const id = z.string().max(100)
  addRoute(routes, {
    method: 'POST',
    path: '/api/apps/:id/consoles/:console',
    log: ({ viewer, params, body }) => consoles.plan(viewer, params.id, params.console, body),
    access: 'person',
    params: z.strictObject({ id, console: id }),
    body: z.record(z.string(), z.unknown()),
    reply: openedConsole,
    handle: ({ viewer, params, body }) => consoles.open(viewer, params.id, params.console, body),
  })

  const path = '/api/consoles/:token'
  app.apiRoutes.push(`GET ${path}`)
  app.route<{ Params: { token: string } }>({
    method: 'GET',
    url: path,
    config: { access: 'person' },
    onRequest: (request, _reply, done) => {
      authorise(core, request, 'person')
      // A cookie comes along whichever page asks, and nothing else protects a WebSocket.
      if (request.ws && !isOwnOrigin(request.headers.origin, core.origin, request.headers.host)) {
        throw new Problem('forbidden')
      }
      done()
    },
    handler: () => {
      throw new Problem('invalid')
    },
    wsHandler: (socket: WebSocket, request) => {
      const { viewer, params } = request
      let place: ReturnType<Consoles['take']>
      try {
        if (!viewer) throw new Problem('signed_out')
        place = consoles.take(viewer, params.token)
      } catch {
        socket.close(closed.gone)
        return
      }
      const { console } = place
      const stillHere = () => {
        try {
          request.viewer = request.lookAgain()
          authorise(core, request, 'person')
          return request.viewer !== undefined && consoles.mayStay(request.viewer, place)
        } catch {
          return false
        }
      }
      let isOver = false
      /** At once, whatever the browser does about it: it may be the one that should not be there. */
      const leave = () => {
        isOver = true
        clearInterval(timer)
        console.close()
      }
      const end = (code: number) => {
        leave()
        socket.close(code)
      }
      const timer = setInterval(() => {
        if (!stillHere()) end(closed.forbidden)
      }, lookMs)
      socket.on('close', leave)
      // What somebody sends that is too large. "close" comes after it.
      socket.on('error', () => undefined)
      socket.on('message', (data, isBinary) => {
        if (isOver) return
        if (isBinary) {
          console.send(bytes(data))
          return
        }
        const size = consoleSize.safeParse(parsed(Buffer.from(bytes(data)).toString()))
        if (size.success) console.resize?.(size.data)
      })
      console.listen({
        data: (part) => {
          if (isOver) return
          if (socket.bufferedAmount > mostWaiting) end(closed.slow)
          else socket.send(part)
        },
        end: () => {
          end(closed.over)
        },
      })
    },
  })
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
