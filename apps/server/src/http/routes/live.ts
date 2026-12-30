import type { LiveMessage } from '@let-there-be/shared'
import { listen, recentNews } from '../../core/events.ts'
import { version } from '../../core/version.ts'
import type { Routes } from '../route.ts'
import { addStream } from '../stream.ts'

/** What happens in the same moment goes out as one message. */
const gatherMs = 150

/** `GET /api/events`: tells open pages what to ask for again. */
export function liveRoute(routes: Routes): void {
  const { core } = routes
  addStream<LiveMessage>(routes, '/api/events', ({ send, stillHere, onClose }) => {
    let news: Parameters<Parameters<typeof listen>[1]>[] = recentNews(core).map(
      ({ paths, audience }) => [paths, audience],
    )
    let timer: NodeJS.Timeout | undefined
    const tell = () => {
      timer = undefined
      const gathered = news
      news = []
      // Rights change and sessions end while the stream is open.
      const now = stillHere()
      if (!now) return
      const paths = gathered.flatMap(([some, audience]) => (audience(now) ? some : []))
      if (paths.length > 0) send({ type: 'changed', paths: [...new Set(paths)] })
    }
    const unlisten = listen(core, (...one) => {
      news.push(one)
      timer ??= setTimeout(tell, gatherMs)
    })
    onClose(() => {
      unlisten()
      clearTimeout(timer)
    })
    send({ type: 'hello', version })
    if (news.length > 0) timer = setTimeout(tell, gatherMs)
  })
}
