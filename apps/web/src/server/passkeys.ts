import type { SessionState } from '@let-there-be/shared'
import {
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'
import { call, Cancelled } from './api'

interface Question<Options> {
  id: string
  options: Options
}

/** Closing the window of the browser is an answer too, and not a failure. */
const orCancelled = (error: unknown): never => {
  if (error instanceof Error && ['NotAllowedError', 'AbortError'].includes(error.name)) {
    throw new Cancelled()
  }
  throw error
}

const askDevice = async () => {
  const { id, options } = await call<Question<PublicKeyCredentialRequestOptionsJSON>>(
    'POST',
    '/session/passkey/question',
  )
  return { id, response: await startAuthentication({ optionsJSON: options }).catch(orCancelled) }
}

export const signInWithPasskey = async () =>
  call<SessionState>('POST', '/session/passkey', await askDevice())

export const proveWithPasskey = async () =>
  call<SessionState>('POST', '/session/proof', { passkey: await askDevice() })

export async function makePasskey(name: string): Promise<void> {
  const { id, options } = await call<Question<PublicKeyCredentialCreationOptionsJSON>>(
    'POST',
    '/me/passkeys/question',
  )
  const response = await startRegistration({ optionsJSON: options }).catch(orCancelled)
  await call('POST', '/me/passkeys', { id, name, response })
}
