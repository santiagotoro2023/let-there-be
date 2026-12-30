import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocketServer, type RawData, type WebSocket } from 'ws'

/** Behind the ports that a question for a console opens. */
export interface FakeConsole {
  kind: 'vnc' | 'term'
  port: string
  ticket: string
  user: string
  name: string
}

const bytes = (data: RawData): Buffer =>
  Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as Buffer)

/** A terminal that repeats what is typed, as the login of a machine does, and knows its own size. */
function terminal(socket: WebSocket, { user, ticket, name }: FakeConsole): void {
  const say = (text: string) => {
    socket.send(Buffer.from(text))
  }
  let isIn = false
  let line = ''
  let size = ''
  const typed = (text: string) => {
    for (const letter of text) {
      if (letter !== '\r') {
        line += letter
        say(letter)
        continue
      }
      if (line === 'size') say(`\r\n${size}\r\n${name} login: `)
      else if (line === 'exit') socket.close()
      else say(`\r\n${name} login: `)
      line = ''
    }
  }
  socket.on('message', (data) => {
    const text = bytes(data).toString()
    if (!isIn) {
      if (text !== `${user}:${ticket}\n`) {
        socket.close()
        return
      }
      isIn = true
      say('OK')
      say(`starting serial terminal on interface serial0\r\n\r\n${name} login: `)
      return
    }
    const [, columns, rows] = /^1:(\d+):(\d+):$/.exec(text) ?? []
    if (columns !== undefined) size = `${columns} x ${String(rows)}`
    const [head = '', length] = /^0:(\d+):/.exec(text) ?? []
    if (length !== undefined) {
      typed(
        bytes(data)
          .subarray(head.length, head.length + Number(length))
          .toString(),
      )
    }
  })
}

const [width, height] = [320, 200]
const words = (...values: number[]) => {
  const all = Buffer.alloc(values.length * 2)
  values.forEach((value, i) => all.writeUInt16BE(value, i * 2))
  return all
}
const long = (value: number) => {
  const all = Buffer.alloc(4)
  all.writeUInt32BE(value)
  return all
}

/** As much of VNC (RFC 6143) as a viewer needs to show something and to press keys. */
function screen(socket: WebSocket, { name }: FakeConsole): void {
  // Each key changes the colour, so that a test sees that it has arrived.
  let shade = 40
  let step = 0
  let waiting = Buffer.alloc(0)
  const picture = () => {
    const pixels = Buffer.alloc(width * height * 4)
    for (let i = 0; i < pixels.length; i += 4) pixels.set([shade, 120, 200, 255], i)
    // One rectangle, raw.
    socket.send(
      Buffer.concat([Buffer.from([0, 0]), words(1, 0, 0, width, height), long(0), pixels]),
    )
  }
  const take = (length: number): Buffer | undefined => {
    if (waiting.length < length) return undefined
    const part = waiting.subarray(0, length)
    waiting = waiting.subarray(length)
    return part
  }
  const hello = [
    {
      length: 12,
      then: () => {
        socket.send(Buffer.from([1, 2]))
      },
    },
    // A question that the viewer answers with the password. Which one is not looked at.
    {
      length: 1,
      then: () => {
        socket.send(Buffer.alloc(16, 7))
      },
    },
    {
      length: 16,
      then: () => {
        socket.send(long(0))
      },
    },
    {
      length: 1,
      then: () => {
        const title = Buffer.from(name)
        const format = Buffer.from([32, 24, 0, 1, 0, 255, 0, 255, 0, 255, 16, 8, 0, 0, 0, 0])
        socket.send(Buffer.concat([words(width, height), format, long(title.length), title]))
      },
    },
  ]
  /** The first byte of a message says what it is, and so how long. */
  const lengths: Readonly<Record<number, number>> = { 0: 20, 3: 10, 4: 8, 5: 6 }
  const read = () => {
    for (;;) {
      const now = hello[step]
      if (now) {
        if (!take(now.length)) return
        step += 1
        now.then()
        continue
      }
      const [kind] = waiting
      if (kind === undefined) return
      if (kind === 2) {
        if (waiting.length < 4 || !take(4 + waiting.readUInt16BE(2) * 4)) return
        continue
      }
      const length = lengths[kind]
      if (length === undefined) {
        socket.close()
        return
      }
      const part = take(length)
      if (!part) return
      if (kind === 4 && part[1] === 1) {
        shade = (shade + 50) % 256
        picture()
      }
      // Only the first one: later ones are answered when something changes.
      if (kind === 3 && part[1] === 0) picture()
    }
  }
  socket.on('message', (data) => {
    waiting = Buffer.concat([waiting, bytes(data)])
    read()
  })
  socket.send(Buffer.from('RFB 003.008\n'))
}

const server = new WebSocketServer({ noServer: true })

export function serveConsole(
  found: FakeConsole,
  ...[request, socket, head]: [IncomingMessage, Duplex, Buffer]
): void {
  server.handleUpgrade(request, socket, head, (open) => {
    if (found.kind === 'vnc') screen(open, found)
    else terminal(open, found)
  })
}

/** Whoever sits at a console is not a connection of the web server any more. */
export function hangUp(): void {
  for (const open of server.clients) open.terminate()
}
