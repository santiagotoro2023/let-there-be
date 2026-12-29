import { Readable } from 'node:stream'
import { heartbeatMs, type LiveMessage } from '@let-there-be/shared'
import { listen, recentNews } from '../../core/events.ts'
import { version } from '../../core/version.ts'
import { Problem } from '../../problem.ts'
import { authorise } from '../access.ts'
import type { Routes } from '../route.ts'

/** What happens in the same moment goes out as one message. */
const gatherMs = 150
/** A browser that takes nothing any more is cut off. It comes back by itself. */
const mostWaiting = 64 * 1024
/** More tabs than anybody has, fewer than would hurt. */
const mostPerSession = 30

/** `GET /api/events`: tells open pages what to ask for again. */
export function liveRoute({ app, core }: Routes): void {
  const streams = new Map<Readable, string>()
  app.apiRoutes.push('GET /api/events')
  // They would hold up the stop for as long as a browser is open.
  app.addHook('preClose', (done) => {
    for (const stream of streams.keys()) stream.destroy()
    done()
  })
  app.route({
    method: 'GET',
    url: '/api/events',
    config: { access: 'person' },
    onRequest: (request, _reply, done) => {
      authorise(core, request, 'person')
      done()
    },
    handler: (request, reply) => {
      const { viewer } = request
      if (!viewer || !request.headers.accept?.includes('text/event-stream')) {
        throw new Problem('invalid')
      }
      const sessionId = viewer.session.id
      const own = [...streams].filter(([, id]) => id === sessionId)
      if (own.length >= mostPerSession) own[0]?.[0].destroy()

      const stream = new Readable({ read: () => undefined })
      streams.set(stream, sessionId)
      const send = (message: LiveMessage) => {
        stream.push(`data: ${JSON.stringify(message)}\n\n`)
        if (stream.readableLength > mostWaiting) stream.destroy()
      }
      /** Rights change and sessions end while the stream is open. */
      const stillHere = () => {
        try {
          request.viewer = request.lookAgain()
          authorise(core, request, 'person')
          return request.viewer
        } catch {
          stream.push(null)
          return undefined
        }
      }

      let news: Parameters<Parameters<typeof listen>[1]>[] = recentNews(core).map(
        ({ paths, audience }) => [paths, audience],
      )
      let timer: NodeJS.Timeout | undefined
      const tell = () => {
        timer = undefined
        const gathered = news
        news = []
        const now = stillHere()
        if (!now) return
        const paths = gathered.flatMap(([some, audience]) => (audience(now) ? some : []))
        if (paths.length > 0) send({ type: 'changed', paths: [...new Set(paths)] })
      }
      const unlisten = listen(core, (...one) => {
        news.push(one)
        timer ??= setTimeout(tell, gatherMs)
      })
      const heartbeat = setInterval(() => {
        if (stillHere()) stream.push(':\n\n')
      }, heartbeatMs)
      stream.once('close', () => {
        streams.delete(stream)
        unlisten()
        clearInterval(heartbeat)
        clearTimeout(timer)
      })
      send({ type: 'hello', version })
      if (news.length > 0) timer = setTimeout(tell, gatherMs)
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
