import { heartbeatMs, type ApiError } from '@let-there-be/shared'
import { ownHeaders, Refused } from './api'

/** The messages of a stream of the server, until it ends. Throws if it falls silent. */
export async function* streamOf<Message>(
  path: string,
  signal: AbortSignal,
): AsyncGenerator<Message, void> {
  const silence = new AbortController()
  const wait = (ms: number) =>
    setTimeout(() => {
      silence.abort()
    }, ms)
  let timer = wait(10_000)
  try {
    const answer = await fetch(`/api${path}`, {
      headers: { ...ownHeaders(), accept: 'text/event-stream' },
      signal: AbortSignal.any([signal, silence.signal]),
    })
    if (answer.status === 401) throw new Refused({ code: 'signed_out' })
    if (!answer.ok) throw new Refused((await answer.json()) as ApiError)
    if (!answer.body) throw new Error('No stream')
    let rest = ''
    const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      clearTimeout(timer)
      timer = wait(heartbeatMs * 2)
      const parts = (rest + value).split('\n\n')
      rest = parts.pop() ?? ''
      for (const part of parts) {
        if (part.startsWith('data: ')) yield JSON.parse(part.slice(6)) as Message
      }
    }
  } finally {
    clearTimeout(timer)
    // Also when whoever listens has had enough: otherwise the connection would stay open.
    silence.abort()
  }
}
