import { machineId } from '@let-there-be/shared'
import { z } from 'zod'
import type { Channel } from '../../core/http.ts'
import { hide } from '../../log.ts'
import { Problem } from '../../problem.ts'
import { console, type OpenConsole } from '../contract.ts'
import * as answers from './answers.ts'
import { ask, keyOf, path, urlOf } from './api.ts'
import { find, nameOf, type Context } from './machines.ts'

/**
 * A console begins with a question for a port and a ticket. Then the same host waits some seconds for
 * a WebSocket that names both. A key is enough for all of it, seen on version 9.3.1.
 */
const opened = z.object({
  port: z.coerce.string(),
  ticket: z.string(),
  user: z.string(),
  password: z.string().optional(),
})
const pingMs = 30_000

async function connect(context: Context, base: string, proxy: string, values = {}) {
  const said = await ask(context, { method: 'POST', path: `${base}/${proxy}`, values }, opened)
  hide(said.ticket)
  if (said.password) hide(said.password)
  const url = urlOf(context, `/api2/json${base}/vncwebsocket`)
  url.searchParams.set('port', said.port)
  url.searchParams.set('vncticket', said.ticket)
  const headers = { authorization: keyOf(context) }
  return { ...said, channel: await context.http.channel(url, { headers, protocol: 'binary' }) }
}

/** Text goes there in frames: `0:<bytes>:<text>`, `1:<columns>:<rows>:`, and `2` to stay awake. */
async function terminal(channel: Channel, user: string, ticket: string): Promise<OpenConsole> {
  channel.send(Buffer.from(`${user}:${ticket}\n`))
  const ping = setInterval(() => {
    channel.send(Buffer.from('2'))
  }, pingMs)
  let to: Parameters<Channel['listen']>[0] | undefined
  let early: Uint8Array[] = []
  let isOver = false
  await new Promise<void>((resolve, reject) => {
    let isIn = false
    const pass = (part: Uint8Array) => {
      if (to) to.data(part)
      else early.push(part)
    }
    channel.listen({
      data: (part) => {
        if (isIn) {
          pass(part)
          return
        }
        if (Buffer.from(part.subarray(0, 2)).toString() !== 'OK') {
          channel.close()
          return
        }
        isIn = true
        if (part.length > 2) pass(part.subarray(2))
        resolve()
      },
      end: () => {
        clearInterval(ping)
        isOver = true
        to?.end()
        // After it is in, nobody waits for this any more.
        reject(new Problem('unreachable', { detail: 'console' }))
      },
    })
  })
  return {
    kind: 'text',
    send: (data) => {
      channel.send(Buffer.concat([Buffer.from(`0:${String(data.length)}:`), data]))
    },
    resize: ({ columns, rows }) => {
      channel.send(Buffer.from(`1:${String(columns)}:${String(rows)}:`))
    },
    listen: (next) => {
      to = next
      for (const part of early) next.data(part)
      early = []
      if (isOver) next.end()
    },
    close: channel.close,
  }
}

async function text(context: Context, base: string): Promise<OpenConsole> {
  const { channel, user, ticket } = await connect(context, base, 'termproxy')
  return terminal(channel, user, ticket)
}

/** One that is off shows nothing, and Proxmox only hangs up. */
async function mustRun(context: Context, base: string): Promise<void> {
  const { status } = await ask(context, { path: `${base}/status/current` }, answers.machineStatus)
  if (status !== 'running') throw new Problem('conflict', { detail: 'stopped' })
}

const one = z.strictObject({ id: machineId })
const machine = {
  ...{ area: 'machine', need: 'use' as const, input: one, name: nameOf },
  object: ({ id }: z.infer<typeof one>) => id,
}

export const consoles = [
  console({
    ...{ ...machine, id: 'console.screen' },
    open: async (context: Context, { id }) => {
      const { base } = await find(context, id)
      await mustRun(context, base)
      const { channel, ticket, password } = await connect(context, base, 'vncproxy', {
        websocket: true,
      })
      // Older versions take the ticket itself as the password.
      return { ...channel, kind: 'screen', password: password ?? ticket }
    },
  }),
  console({
    ...{ ...machine, id: 'console.text' },
    open: async (context: Context, { id }) => {
      const { base } = await find(context, id)
      await mustRun(context, base)
      return text(context, base)
    },
  }),
  console({
    ...{ id: 'console.host', area: 'host', need: 'manage' },
    input: z.strictObject({ node: z.string().regex(/^[a-zA-Z\d][a-zA-Z\d-]{0,62}$/) }),
    object: ({ node }) => node,
    open: (context: Context, { node }) => text(context, path`/nodes/${node}`),
  }),
]
