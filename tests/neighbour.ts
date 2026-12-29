import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type RequestListener, type Server } from 'node:http'
import { createServer as createSecure } from 'node:https'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { certificateFor } from '../apps/server/src/http/certificate.ts'

interface Answer {
  status?: number
  headers?: Record<string, string>
  /** Hangs up instead of answering. */
  down?: boolean
}

export interface Neighbour {
  /** The address of a pretended app, which answers with a page that carries its name. */
  at: (app: string) => string
  /** The same behind a certificate that nobody vouches for. */
  secureAt: (app: string) => string
  /** From now on it answers like this. Nothing: normally. */
  let: (app: string, answer?: Answer) => void
  close: () => void
}

/** Other people's apps, all of them pretended by one server. */
export async function openNeighbour(): Promise<Neighbour> {
  const answers = new Map<string, Answer>()
  const listener: RequestListener = (request, reply) => {
    const app = (request.url ?? '').split('/')[1] ?? ''
    const { status = 200, headers = {}, down } = answers.get(app) ?? {}
    if (down) {
      request.socket.destroy()
      return
    }
    reply
      .writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...headers })
      .end(`<!doctype html><title>${app}</title><h1>This is ${app}</h1><input aria-label="Note">`)
  }
  const dir = mkdtempSync(join(tmpdir(), 'let-there-be-neighbour-'))
  const plain = createServer(listener)
  const secure = createSecure(await certificateFor('localhost', dir), listener)
  rmSync(dir, { recursive: true })
  const listen = (server: Server) =>
    new Promise<number>((done) => {
      // Where the server under test listens too. On ::1 it could get the same port as that one,
      // and would then answer in its place.
      server.listen(0, '127.0.0.1', () => {
        done((server.address() as AddressInfo).port)
      })
    })
  const [port, securePort] = await Promise.all([listen(plain), listen(secure)])
  return {
    at: (app) => `http://localhost:${String(port)}/${app}/`,
    secureAt: (app) => `https://localhost:${String(securePort)}/${app}/`,
    let: (app, answer = {}) => {
      answers.set(app, answer)
    },
    close: () => {
      for (const server of [plain, secure]) {
        server.close()
        server.closeAllConnections()
      }
    },
  }
}
