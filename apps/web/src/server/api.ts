import {
  brand,
  confirmationHeader,
  idleHeader,
  type ApiError,
  type Confirmation,
  type AppActivity,
  type OwnConfirmable,
} from '@let-there-be/shared'
import { isIdle } from './idle'

/** The server said no, or said nothing at all: `offline`. */
export class Refused extends Error {
  override name = 'Refused'
  readonly problem:
    | ApiError
    | { code: 'offline'; detail?: undefined; permission?: undefined; retryAfterMs?: undefined }

  constructor(problem: Refused['problem']) {
    super(problem.code)
    this.problem = problem
  }
}

/** Somebody closed the question "sign in again". Nothing has to be said about that. */
export class Cancelled extends Error {
  override name = 'Cancelled'
}

export const refusal = (error: unknown): Refused['problem'] | undefined =>
  error instanceof Refused ? error.problem : undefined

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'

let eyes: string | undefined
/** From now on the server answers as for that role or person, and changes nothing. */
export const borrowEyes = (whose: string | undefined): void => {
  eyes = whose
}

const listeners: {
  prove?: () => Promise<boolean>
  signedOut?: () => void
  /** Whether the server has gone away. Then nothing is changed any more. */
  lost?: () => boolean
} = {}
/** The session is over. Whoever notices says so. */
export const sayGone = (): void => listeners.signedOut?.()

/** `prove` asks for a new sign-in and says whether it worked. */
export const onApi = (handlers: typeof listeners): void => {
  Object.assign(listeners, handlers)
}

/** What every request says about this page. */
export const ownHeaders = (): Record<string, string> => ({
  'x-requested-with': brand.id,
  ...(eyes && { 'x-view-as': eyes }),
  ...(isIdle() && { [idleHeader]: '1' }),
})

async function send(method: Method, path: string, body?: object, token?: string): Promise<unknown> {
  // A file goes as it is.
  const isFile = body instanceof Blob
  let answer: Response
  let content: unknown
  try {
    answer = await fetch(`/api${path}`, {
      method,
      headers: {
        ...ownHeaders(),
        ...(token && { [confirmationHeader]: token }),
        ...(body && {
          'content-type': isFile ? 'application/octet-stream' : 'application/json',
        }),
      },
      ...(body && { body: isFile ? body : JSON.stringify(body) }),
    })
    content = await answer.json()
  } catch {
    // No connection, or somebody in between answered with a page of their own.
    throw new Refused({ code: 'offline' })
  }
  if (answer.ok) return content
  throw new Refused(content as ApiError)
}

/**
 * The one way to the server. What comes back was checked there, against the same schema that
 * `Reply` is taken from.
 */
export async function call<Reply>(
  method: Method,
  path: string,
  body?: object,
  token?: string,
): Promise<Reply> {
  if (method !== 'GET' && listeners.lost?.()) throw new Refused({ code: 'offline' })
  const sent = method === 'POST' || method === 'PATCH' ? (body ?? {}) : undefined
  try {
    return (await send(method, path, sent, token)) as Reply
  } catch (error) {
    const problem = refusal(error)
    if (problem?.code === 'signed_out') sayGone()
    if (problem?.detail !== 'sign_in_again' || !listeners.prove) throw error
    if (!(await listeners.prove())) throw new Cancelled()
    return (await send(method, path, sent, token)) as Reply
  }
}

/**
 * A file of any size, which goes on to a service. `fetch` cannot say how far it is, so this is the
 * older way. The signal stops it.
 */
export function sendFile<Reply>(
  path: string,
  file: File,
  { onProgress, signal }: { onProgress: (done: number) => void; signal: AbortSignal },
): Promise<Reply> {
  if (listeners.lost?.()) return Promise.reject(new Refused({ code: 'offline' }))
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', `/api${path}`)
    request.responseType = 'json'
    for (const [name, value] of Object.entries(ownHeaders())) request.setRequestHeader(name, value)
    request.setRequestHeader('content-type', 'application/x-passing-through')
    request.upload.addEventListener('progress', ({ loaded }) => {
      onProgress(loaded)
    })
    request.addEventListener('load', () => {
      const answer = request.response as unknown
      if (request.status >= 200 && request.status < 300) resolve(answer as Reply)
      else {
        const problem = answer as ApiError | null
        if (problem?.code === 'signed_out') sayGone()
        reject(new Refused(problem ?? { code: 'offline' }))
      }
    })
    request.addEventListener('error', () => {
      reject(new Refused({ code: 'offline' }))
    })
    request.addEventListener('abort', () => {
      reject(new Cancelled())
    })
    signal.addEventListener('abort', () => {
      request.abort()
    })
    request.send(file)
  })
}

/**
 * For what somebody has just confirmed in a dialog. The server gives a token for exactly this
 * action and object, and does nothing without it (docs/SECURITY.md section 7).
 */
export async function callConfirmed<Reply>(
  deed: Confirmation & { action: OwnConfirmable | AppActivity },
  method: 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: object,
): Promise<Reply> {
  const { token } = await call<{ token: string }>('POST', '/confirmations', deed)
  return call<Reply>(method, path, body, token)
}
