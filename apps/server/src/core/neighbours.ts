import { connect } from 'node:net'

/** A machine that is there says so at once, even if only to say no. */
const patienceMs = 800

function answers(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const link = connect({ host, port, timeout: patienceMs })
    const end = (there: boolean) => () => {
      link.destroy()
      resolve(there)
    }
    link.on('connect', end(true))
    link.on('timeout', end(false))
    link.on('error', (error: NodeJS.ErrnoException) => {
      end(error.code === 'ECONNREFUSED' || error.code === 'ECONNRESET')()
    })
  })
}

/** Whether something uses this address. One that never answers anybody is not found. */
export const isTaken = async (address: string): Promise<boolean> =>
  (await Promise.all([22, 80, 443, 9].map((port) => answers(address, port)))).includes(true)

const toNumber = (address: string) =>
  address.split('.').reduce((all, part) => all * 256 + Number(part), 0)
const toAddress = (value: number) =>
  [24, 16, 8, 0].map((shift) => String(Math.floor(value / 2 ** shift) % 256)).join('.')

/** From the top, because routers hand out their addresses mostly from the middle. */
export function candidates(network: string, not: readonly string[], most = 40): string[] {
  const [address = '', length = ''] = network.split('/')
  const size = 2 ** (32 - Number(length))
  const first = Math.floor(toNumber(address) / size) * size
  const found: string[] = []
  // The last ones are often a router. And a large network is not looked through to its end.
  for (let at = Math.min(size, 256) - 6; at > 1 && found.length < most; at--) {
    const one = toAddress(first + at)
    if (one !== address && !not.includes(one)) found.push(one)
  }
  return found
}

export async function findFree(
  network: string,
  not: readonly string[],
  taken: (address: string) => Promise<boolean> = isTaken,
): Promise<string | undefined> {
  const all = candidates(network, not)
  for (let at = 0; at < all.length; at += 8) {
    const some = all.slice(at, at + 8)
    const used = await Promise.all(some.map(taken))
    const free = some.find((_, place) => !used[place])
    if (free) return free
  }
  return undefined
}
