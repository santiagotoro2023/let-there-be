import {
  certificateId,
  certificateWay,
  certificateWays,
  dnsProviders,
  newCertificate,
  webCertificates,
  type WebCertificate,
  type WebCertificates,
} from '@let-there-be/shared'
import { setTimeout as pause } from 'node:timers/promises'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import { askAgent } from '../agent.ts'
import { action, read, type ConnectionContext, type Health, type Listener } from '../contract.ts'
import { nothing } from './answers.ts'
import providers from './providers.json' with { type: 'json' }

type Context = ConnectionContext<Record<string, never>>

const day = 86_400_000
/** So early that somebody has time to do something about it (docs/SCREENS.md, "Alerts"). */
const early = 21 * day

/** As the agent answers (agent/certificates.go). */
const overview = z.object({
  certificates: z.array(
    z.object({
      ...{ name: z.string(), chain: z.string(), key: z.string(), how: z.enum(certificateWays) },
      ...{ names: z.array(z.string()), issuer: z.string(), from: z.string(), until: z.string() },
      ...{ sites: z.array(z.string()), problem: z.string(), tried: z.string() },
    }),
  ),
  way: z
    .object({
      ...{ authority: z.string(), root: z.string(), email: z.string(), provider: z.string() },
      ...{ given: z.array(z.string()), resolvers: z.array(z.string()), wait: z.number() },
    })
    .nullable(),
  running: z.string().nullable(),
})
const begun = z.object({ id: z.string() })
const job = z.object({ state: z.enum(['running', 'done', 'failed']), lines: z.array(z.string()) })

/** Some live for a few days only. For them three weeks would be always. */
function isLate({ from, until }: { from: string; until: string }, now: number): boolean {
  const [begin, end] = [Date.parse(from), Date.parse(until)]
  return end - now < Math.min(early, (end - begin) / 4)
}

export async function certificatesOf(context: Context): Promise<WebCertificates> {
  const { certificates, ...rest } = await askAgent(
    context,
    { path: '/nginx/certificates' },
    overview,
  )
  return {
    ...rest,
    certificates: certificates.map((one) => ({
      ...one,
      // Over there, "never" is the year 1.
      tried: one.tried.startsWith('0001') ? null : one.tried,
      isLate: isLate(one, Date.now()),
    })),
  }
}

const titleOf = ({ name, names, chain }: WebCertificate) => name || (names[0] ?? chain)

export const troublesOf = ({ certificates }: WebCertificates): NonNullable<Health['troubles']> =>
  certificates
    .filter((one) => one.isLate || one.problem !== '')
    .map((one) => ({
      kind: one.isLate ? 'certificate_ends' : 'certificate_failed',
      thing: titleOf(one),
    }))

const none = z.strictObject({})
const area = 'sites'
const one = z.strictObject({ name: certificateId })

/** Getting one takes minutes. The agent does it by itself, and this listens. */
const fetched = {
  area,
  need: 'manage',
  level: 1,
  long: true,
  follow: async (context: Context, id: string, listener: Listener) => {
    for (let heard = 0; ;) {
      const { state, lines } = await askAgent(context, { path: `/nginx/jobs/${id}` }, job)
      for (const line of lines.slice(heard)) {
        listener.say(line)
      }
      heard = lines.length
      if (state === 'done') return
      if (state === 'failed') throw new Problem('refused', { detail: 'certificate_failed' })
      await pause(1000, undefined, { signal: context.signal })
    }
  },
  cancel: async (context: Context, id: string) => {
    await askAgent(context, { method: 'DELETE', path: `/nginx/jobs/${id}` }, nothing)
  },
} as const

export const certificateReads = [
  read({
    ...{ id: 'certificates', area, query: none, reply: webCertificates },
    forModel:
      'Lists the certificates of the websites: for which names, until when, who issued them, and which could not be renewed.',
    run: (context: Context) => certificatesOf(context),
  }),
  read({
    ...{ id: 'providers', area, need: 'manage', query: none, reply: dnsProviders },
    run: () => Promise.resolve(providers),
  }),
]

export const certificateActions = [
  action({
    ...{ id: 'certificate.way', area, need: 'manage', level: 1 },
    ...{ input: certificateWay, object: () => 'nginx' },
    run: async (context: Context, body) => {
      await askAgent(context, { method: 'PUT', path: '/nginx/certificates/way', body }, nothing)
    },
  }),
  action({
    ...{ ...fetched, id: 'certificate.get', input: newCertificate },
    object: ({ name }) => name,
    run: async (context: Context, body) =>
      (await askAgent(context, { method: 'POST', path: '/nginx/certificates', body }, begun)).id,
  }),
  action({
    ...{ ...fetched, id: 'certificate.renew', input: one },
    object: ({ name }) => name,
    run: async (context: Context, { name }) => {
      const path = `/nginx/certificates/${name}/renew`
      return (await askAgent(context, { method: 'POST', path }, begun)).id
    },
  }),
  action({
    ...{ id: 'certificate.bring', area, need: 'manage', level: 1 },
    input: one.extend({
      chain: z.string().min(1).max(100_000),
      key: z.string().min(1).max(20_000),
    }),
    hidden: ['key'],
    object: ({ name }) => name,
    run: async (context: Context, { name, ...body }) => {
      const path = `/nginx/certificates/${name}`
      await askAgent(context, { method: 'PUT', path, body, slow: true }, nothing)
    },
  }),
  action({
    ...{ id: 'certificate.delete', area, need: 'manage', level: 2 },
    ...{ input: one, object: ({ name }: { name: string }) => name },
    run: async (context: Context, { name }) => {
      await askAgent(context, { method: 'DELETE', path: `/nginx/certificates/${name}` }, nothing)
    },
  }),
]
