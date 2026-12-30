import {
  vpnAdvice,
  vpnDeviceChange,
  vpnDeviceOnly,
  vpnDeviceWish,
  vpnHistory,
  vpnOutside,
  vpnServer,
  vpnServerWish,
  type VpnDevice,
  type VpnDeviceWish,
} from '@let-there-be/shared'
import { resolve4, resolve6 } from 'node:dns/promises'
import { isIP } from 'node:net'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import { agentStatus, askAgent } from '../agent.ts'
import { action, connector, read, type ConnectionContext } from '../contract.ts'
import { history, historyOf, made, nothing, outside, overview, serverOf } from './answers.ts'

const config = z.strictObject({})
type Config = z.infer<typeof config>
type Context = ConnectionContext<Config>

const none = z.strictObject({})
const vpn = 'vpn'
const server = 'server'
const waiting = z.strictObject({ id: z.string().regex(/^[\w.]{1,64}$/) })
const deviceAt = (id: string) => `/wireguard/devices/${encodeURIComponent(id)}`

const readServer = async (context: Context) => {
  const [found, { machine }] = await Promise.all([
    askAgent(context, { path: '/wireguard' }, overview),
    askAgent(context, { path: '/status' }, agentStatus),
  ])
  return serverOf(found, machine)
}

const deviceName = async (context: Context, id: string): Promise<string> =>
  (await readServer(context)).devices.find((one) => one.id === id)?.name ?? id

const wishOf = ({ reach, ...rest }: VpnDeviceWish) => ({
  ...rest,
  reach: { kind: reach.kind, places: reach.kind === 'chosen' ? reach.places : [] },
})

/** What is there already, in the words that a change has. */
async function settingsNow(context: Context) {
  const now = await askAgent(context, { path: '/wireguard' }, overview)
  const { digest, addresses, port, mtu, advice } = now
  return { digest, addresses, port, mtu, advice }
}

/** The digest says on which state it is based. The agent refuses it if the file is another one by now. */
async function change(context: Context, wanted: object): Promise<void> {
  const body = { newKey: false, ...(await settingsNow(context)), ...wanted }
  await askAgent(context, { method: 'PUT', path: '/wireguard', body }, nothing)
}

const oursOf = async (context: Context, id: string): Promise<VpnDevice> => {
  const found = (await readServer(context)).devices.find((one) => one.id === id)
  if (!found) throw new Problem('not_found')
  if (found.isForeign) throw new Problem('conflict', { detail: 'by_hand' })
  return found
}

/**
 * Whether somebody stands on the branch that they saw off. Who comes through the VPN comes from its
 * machine, which hides the device they have. So it could be any that is connected and can get here.
 */
async function cutsOff(
  context: Context,
  input: { id: string } | ({ id: string } & Omit<VpnDeviceWish, 'on'>),
  from: string,
): Promise<boolean> {
  if (isIP(context.address.hostname) ? context.address.hostname !== from : true) return false
  const found = (await readServer(context)).devices.find(({ id }) => id === input.id)
  if (!found?.isConnected) return false
  const stays =
    'reach' in input &&
    input.reach.kind === found.reach.kind &&
    input.reach.places.join() === found.reach.places.join() &&
    (input.addresses.length === 0 || input.addresses.join() === found.addresses.join())
  return !stays
}

/** WireGuard, looked after by our agent on its machine (docs/services/vpn.md). */
export const wireguard = connector<Config>({
  id: 'wireguard',
  accounts: ['shared'],
  behindAgent: true,
  areas: [
    {
      id: vpn,
      objects: false,
      actions: ['add', 'change', 'on', 'off', 'key', 'delete'].map((one) => `device.${one}`),
    },
    {
      id: server,
      objects: false,
      actions: ['server.advice', 'server.change', 'server.key', 'server.keep', 'server.back'],
    },
  ],
  config,
  credentials: [{ id: 'secret', secret: true }],
  every: () => ({ watched: 5, otherwise: 60 }),
  health: async (context) => {
    const { version, modules } = await askAgent(context, { path: '/status' }, agentStatus)
    if (!modules.includes('wireguard')) throw new Problem('unsupported_version')
    return { version, agent: version }
  },
  reads: [
    read({
      ...{ id: 'server', area: vpn, query: none, reply: vpnServer },
      forModel:
        'Lists the VPN server and its devices: who they belong to, whether they are connected, what they may reach.',
      run: readServer,
    }),
    read({
      ...{ id: 'history', area: vpn, query: vpnDeviceOnly, reply: vpnHistory },
      run: async (context: Context, { id }) =>
        historyOf(
          await askAgent(
            context,
            { path: `/wireguard/history/${encodeURIComponent(id)}` },
            history,
          ),
        ),
    }),
    read({
      ...{ id: 'outside', area: server, need: 'manage', slow: true },
      ...{ query: none, reply: vpnOutside },
      run: async (context: Context) => {
        const [found, { advice }] = await Promise.all([
          askAgent(context, { method: 'POST', path: '/wireguard/outside' }, outside),
          settingsNow(context),
        ])
        const { address, shared } = found
        return { address, isShared: shared, leadsTo: await leadsTo(advice.endpoint) }
      },
    }),
  ],
  actions: [
    action({
      ...{ id: 'device.add', area: vpn, need: 'manage', level: 1, tells: true },
      input: vpnDeviceWish,
      object: ({ name }) => name,
      run: async (context: Context, wish) => {
        const body = wishOf(wish)
        const path = '/wireguard/devices'
        return (await askAgent(context, { method: 'POST', path, body }, made)).config
      },
    }),
    action({
      ...{ id: 'device.change', area: vpn, need: 'manage', level: 1 },
      input: vpnDeviceChange,
      object: ({ id }) => id,
      name: deviceName,
      cutsOff,
      run: async (context: Context, { id, ...wish }) => {
        const { on } = await oursOf(context, id)
        const body = wishOf({ ...wish, on })
        await askAgent(context, { method: 'PUT', path: deviceAt(id), body }, nothing)
      },
    }),
    ...([true, false] as const).map((on) =>
      action({
        ...{ id: on ? 'device.on' : 'device.off', area: vpn, need: 'manage', level: on ? 1 : 2 },
        input: vpnDeviceOnly,
        object: ({ id }) => id,
        name: deviceName,
        ...(!on && { cutsOff }),
        run: async (context: Context, { id }) => {
          const { name, person, reach, networks, keepalive, addresses } = await oursOf(context, id)
          const body = wishOf({ name, person, reach, networks, keepalive, addresses, on })
          await askAgent(context, { method: 'PUT', path: deviceAt(id), body }, nothing)
        },
      }),
    ),
    action({
      ...{ id: 'device.key', area: vpn, need: 'manage', level: 2, tells: true },
      input: vpnDeviceOnly,
      object: ({ id }) => id,
      name: deviceName,
      cutsOff,
      run: async (context: Context, { id }) => {
        await oursOf(context, id)
        const path = `${deviceAt(id)}/key`
        return (await askAgent(context, { method: 'POST', path }, made)).config
      },
    }),
    action({
      ...{ id: 'device.delete', area: vpn, need: 'manage', level: 3 },
      input: vpnDeviceOnly,
      object: ({ id }) => id,
      name: deviceName,
      cutsOff,
      run: async (context: Context, { id }) => {
        await oursOf(context, id)
        await askAgent(context, { method: 'DELETE', path: deviceAt(id) }, nothing)
      },
    }),
    action({
      ...{ id: 'server.advice', area: server, need: 'manage', level: 1 },
      input: vpnAdvice,
      object: () => 'server',
      run: async (context: Context, { digest, ...advice }) => {
        await change(context, { digest, advice })
      },
    }),
    action({
      ...{ id: 'server.change', area: server, need: 'manage', level: 2 },
      input: vpnServerWish,
      object: () => 'server',
      run: change,
    }),
    action({
      ...{ id: 'server.key', area: server, need: 'manage', level: 3 },
      ...{ input: none, object: () => 'server' },
      // Typed by whoever does it, since every device needs a new file afterwards.
      name: async (context: Context) => (await readServer(context)).machine,
      run: (context: Context) => change(context, { newKey: true }),
    }),
    ...(['keep', 'back'] as const).map((answer) =>
      action({
        ...{ id: `server.${answer}`, area: server, need: 'manage', level: 1 },
        input: waiting,
        object: () => 'server',
        run: async (context: Context, { id }) => {
          const path = `/changes/${id}/${answer === 'keep' ? 'keep' : 'rollback'}`
          await askAgent(context, { method: 'POST', path }, nothing)
        },
      }),
    ),
  ],
})

async function leadsTo(name: string): Promise<string[] | null> {
  if (!name) return null
  if (isIP(name)) return [name]
  const found = await Promise.allSettled([resolve4(name), resolve6(name)])
  const all = found.flatMap((one) => (one.status === 'fulfilled' ? one.value : []))
  return all.length > 0 ? all : null
}
