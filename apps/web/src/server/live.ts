import { brand, heartbeatMs, type LiveMessage } from '@let-there-be/shared'
import { useEffect } from 'react'
import { createStore } from '../app/store'
import { version } from '../app/version'
import { loadSession, useViewer } from '../app/session'
import { onApi, ownHeaders, refusal, Refused, sayGone } from './api'
import { askAgain, askEverythingAgain } from './queries'

/** Whether the server has gone away while somebody works. */
const lost = createStore(false)
export const useLost = lost.use
onApi({ lost: lost.get })

/** Whether the server is another version by now than these pages. */
const outdated = createStore<string | undefined>(undefined)
export const useOutdated = () => outdated.use() !== undefined
/** Once for every version. If a cache in between keeps the old pages, this would never end. */
export function reloadPages(): void {
  const next = outdated.get()
  const key = `${brand.id}.reloaded`
  if (next === undefined || sessionStorage.getItem(key) === next) return
  sessionStorage.setItem(key, next)
  window.location.reload()
}
// The files of the old version are gone, so a part that has not been loaded yet cannot come any more.
window.addEventListener('vite:preloadError', reloadPages)

const seconds = (count: number) => count * 1000
/** A hidden page lets go: browsers allow only six connections to one server at a time. */
const hiddenFor = seconds(60)

/** The messages of the stream, until it ends. Throws if it falls silent. */
async function* messages(signal: AbortSignal): AsyncGenerator<LiveMessage, void> {
  const silence = new AbortController()
  let timer = setTimeout(() => {
    silence.abort()
  }, seconds(10))
  try {
    const answer = await fetch('/api/events', {
      headers: { ...ownHeaders(), accept: 'text/event-stream' },
      signal: AbortSignal.any([signal, silence.signal]),
    })
    if (answer.status === 401) throw new Refused({ code: 'signed_out' })
    if (!answer.ok || !answer.body) throw new Error(`No stream: ${String(answer.status)}`)
    let rest = ''
    const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        silence.abort()
      }, heartbeatMs * 2)
      const parts = (rest + value).split('\n\n')
      rest = parts.pop() ?? ''
      for (const part of parts) {
        if (part.startsWith('data: ')) yield JSON.parse(part.slice(6)) as LiveMessage
      }
    }
  } finally {
    clearTimeout(timer)
    // Also when whoever listens has had enough: otherwise the connection would stay open.
    silence.abort()
  }
}

/** Listens, and comes back whenever the stream ends. */
async function follow(signal: AbortSignal): Promise<void> {
  /** A function, because it changes while this waits. */
  const over = () => signal.aborted
  let first = true
  let goneSince: number | undefined
  while (!over()) {
    try {
      for await (const message of messages(signal)) {
        if (message.type === 'changed') {
          void askAgain(...message.paths)
          // Lost connections are noticed here anyway.
          if (message.paths.includes('/session')) void loadSession().catch(() => undefined)
          continue
        }
        goneSince = undefined
        lost.set(false)
        if (message.version !== version) outdated.set(message.version)
        // While it was gone, anything may have happened.
        if (!first) void askEverythingAgain()
        first = false
      }
    } catch (error) {
      if (refusal(error)?.code === 'signed_out') {
        sayGone()
        return
      }
      // Whether it fell silent or refused: it is not there.
    }
    if (over()) return
    goneSince ??= Date.now()
    // An update restarts the server in a second or two. That is not worth a word.
    if (Date.now() - goneSince > seconds(3)) lost.set(true)
    await new Promise((done) => setTimeout(done, seconds(1)))
  }
}

/** Keeps the open pages up to date while somebody is signed in. */
export function useLive(): void {
  const { me } = useViewer()
  useEffect(() => {
    let controller: AbortController | undefined
    let hidden: number | undefined
    let away = false
    const begin = () => {
      controller = new AbortController()
      void follow(controller.signal)
    }
    const look = () => {
      window.clearTimeout(hidden)
      if (document.visibilityState === 'hidden') {
        hidden = window.setTimeout(() => {
          away = true
          controller?.abort()
        }, hiddenFor)
      } else if (away) {
        away = false
        void askEverythingAgain()
        begin()
      }
    }
    begin()
    document.addEventListener('visibilitychange', look)
    return () => {
      document.removeEventListener('visibilitychange', look)
      window.clearTimeout(hidden)
      controller?.abort()
      lost.set(false)
    }
    // Somebody else, or somebody else's eyes: other news.
  }, [me.id, me.role.id, me.viewingAs])
}
