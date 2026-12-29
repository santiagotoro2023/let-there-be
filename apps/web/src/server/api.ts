import {
  brand,
  confirmationHeader,
  type ApiError,
  type Confirmation,
  type OwnConfirmable,
} from '@let-there-be/shared'

/** The server said no, or said nothing at all: `offline`. */
export class Refused extends Error {
  override name = 'Refused'
  readonly problem: ApiError | { code: 'offline'; detail?: undefined; retryAfterMs?: undefined }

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

const listeners: { prove?: () => Promise<boolean>; signedOut?: () => void } = {}
/** `prove` asks for a new sign-in and says whether it worked. */
export const onApi = (handlers: typeof listeners): void => {
  Object.assign(listeners, handlers)
}

async function send(method: Method, path: string, body?: object, token?: string): Promise<unknown> {
  let answer: Response
  let content: unknown
  try {
    answer = await fetch(`/api${path}`, {
      method,
      headers: {
        'x-requested-with': brand.id,
        ...(eyes && { 'x-view-as': eyes }),
        ...(token && { [confirmationHeader]: token }),
        ...(body && { 'content-type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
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
  const sent = method === 'POST' || method === 'PATCH' ? (body ?? {}) : undefined
  try {
    return (await send(method, path, sent, token)) as Reply
  } catch (error) {
    const problem = refusal(error)
    if (problem?.code === 'signed_out') listeners.signedOut?.()
    if (problem?.detail !== 'sign_in_again' || !listeners.prove) throw error
    if (!(await listeners.prove())) throw new Cancelled()
    return (await send(method, path, sent, token)) as Reply
  }
}

/**
 * For what somebody has just confirmed in a dialog. The server gives a token for exactly this
 * action and object, and does nothing without it (docs/SECURITY.md section 7).
 */
export async function callConfirmed<Reply>(
  deed: Confirmation & { action: OwnConfirmable },
  method: 'PATCH' | 'DELETE',
  path: string,
  body?: object,
): Promise<Reply> {
  const { token } = await call<{ token: string }>('POST', '/confirmations', deed)
  return call<Reply>(method, path, body, token)
}
