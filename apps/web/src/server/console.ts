import type { App, OpenedConsole } from '@let-there-be/shared'
import { call } from './api'

/** Asks for a console of an app. Whoever gets one has half a minute to look into it. */
export const openConsole = (app: App, id: string, input: object): Promise<OpenedConsole> =>
  call('POST', `/apps/${app.id}/consoles/${id}`, input)

export function sitAt(token: string): WebSocket {
  const address = new URL(`/api/consoles/${token}`, location.href)
  address.protocol = address.protocol === 'https:' ? 'wss:' : 'ws:'
  const socket = new WebSocket(address)
  socket.binaryType = 'arraybuffer'
  return socket
}

/** Why the server hangs up, from `http/routes/consoles.ts`. */
export const mayNotStay = 4403
