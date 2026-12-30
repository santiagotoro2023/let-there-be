import { Readable } from 'node:stream'
import { heartbeatMs } from '@let-there-be/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { Viewer } from '../core/sessions.ts'
import { Problem } from '../problem.ts'
import { authorise } from './access.ts'
import type { Routes } from './route.ts'

/** A browser that takes nothing any more is cut off. It comes back by itself. */
const mostWaiting = 64 * 1024
/** More tabs than anybody has, fewer than would hurt. */
const mostPerSession = 30

export interface Stream<Message> {
  send: (message: Message) => void
  /** Who listens, with the rights of this moment. Undefined, and it ends, if they may no longer. */
  stillHere: () => Viewer | undefined
  end: () => void
  onClose: (then: () => void) => void
}

/** An answer that goes on for as long as somebody listens. */
export function addStream<Message>(
  { app, core }: Routes,
  path: `/api/${string}`,
  begin: (stream: Stream<Message>, request: FastifyRequest, viewer: Viewer) => void,
): void {
  const streams = new Map<Readable, string>()
  app.apiRoutes.push(`GET ${path}`)
  // They would hold up the stop for as long as a browser is open.
  app.addHook('preClose', (done) => {
    for (const stream of streams.keys()) stream.destroy()
    done()
  })
  app.route({
    method: 'GET',
    url: path,
    config: { access: 'person' },
    onRequest: (request, _reply, done) => {
      authorise(core, request, 'person')
      done()
    },
    handler: (request, reply): FastifyReply => {
      const { viewer } = request
      if (!viewer || !request.headers.accept?.includes('text/event-stream')) {
        throw new Problem('invalid')
      }
      const sessionId = viewer.session.id
      const stream = new Readable({ read: () => undefined })
      let isOver = false
      const push = (text: string) => {
        if (isOver || stream.destroyed) return
        // What is about to be sent does not count: one message may be long.
        if (stream.readableLength > mostWaiting) stream.destroy()
        else stream.push(text)
      }
      const end = () => {
        if (!isOver && !stream.destroyed) stream.push(null)
        isOver = true
      }
      const stillHere = () => {
        try {
          request.viewer = request.lookAgain()
          authorise(core, request, 'person')
          return request.viewer
        } catch {
          end()
          return undefined
        }
      }
      const send = (message: Message) => {
        push(`data: ${JSON.stringify(message)}\n\n`)
      }
      // First, because it may refuse. Then the answer is an ordinary one.
      begin(
        { send, stillHere, end, onClose: (then) => stream.once('close', then) },
        request,
        viewer,
      )
      const own = [...streams].filter(([, id]) => id === sessionId)
      if (own.length >= mostPerSession) own[0]?.[0].destroy()
      streams.set(stream, sessionId)
      const heartbeat = setInterval(() => {
        if (stillHere()) push(':\n\n')
      }, heartbeatMs)
      stream.once('close', () => {
        streams.delete(stream)
        clearInterval(heartbeat)
      })
      return (
        reply
          .header('content-type', 'text/event-stream')
          .header('cache-control', 'no-store')
          // NGINX would otherwise gather it into larger parts.
          .header('x-accel-buffering', 'no')
          .send(stream)
      )
    },
  })
}
