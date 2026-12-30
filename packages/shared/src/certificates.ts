import { z } from 'zod'
import { siteName } from './sites.ts'

/** Certificates of the sites, as our agent beside NGINX looks after them (docs/AGENT.md). */
export const certificateId = z
  .string()
  .max(80)
  .regex(/^[a-z\d][a-z\d.-]*$/)
  .refine((name) => !name.includes('..'))

/** Over the DNS, over port 80, brought by somebody, or looked after by another program. */
export const certificateWays = ['dns', 'http', 'brought', 'elsewhere'] as const

export const webCertificate = z.strictObject({
  /** Empty if another program looks after it. */
  name: z.string(),
  chain: z.string(),
  key: z.string(),
  how: z.enum(certificateWays),
  names: z.array(z.string()),
  issuer: z.string(),
  from: z.string(),
  until: z.string(),
  /** Who uses it. */
  sites: z.array(z.string()),
  /** Why it could not be renewed the last time, in the words of whoever refused. */
  problem: z.string(),
  tried: z.string().nullable(),
  /** It runs out soon, and by now it should have been renewed. */
  isLate: z.boolean(),
})
export type WebCertificate = z.infer<typeof webCertificate>

const way = {
  /** The directory of an authority. Empty: Let's Encrypt. */
  authority: z.union([z.literal(''), z.url({ protocol: /^https$/ })]),
  /** The root of an authority of one's own, which no system knows. */
  root: z.string().max(100_000),
  email: z.union([z.literal(''), z.email()]),
  /** Who keeps the domain, as `lego` calls them. Empty: only over port 80. */
  provider: z.string().regex(/^[a-z\d]{0,40}$/),
  /** Whom to ask for names, for example `1.1.1.1:53`. Empty: whom the machine asks. */
  resolvers: z.array(z.string().regex(/^[\w[][\w.:[\]-]{0,79}$/)).max(5),
  /** Seconds to wait instead of looking whether the DNS has changed. 0: look. */
  wait: z.int().min(0).max(3600),
}
export const certificateWay = z.strictObject({
  ...way,
  /** An empty one goes. One that is missing stays as it is. */
  values: z.record(z.string().regex(/^[A-Z][A-Z\d_]*$/), z.string().max(8000)),
})
export type CertificateWay = z.infer<typeof certificateWay>

export const webCertificates = z.strictObject({
  certificates: z.array(webCertificate),
  /** `given` says which values there are. Nobody can read them. */
  way: z.strictObject({ ...way, given: z.array(z.string()) }).nullable(),
  /** The one that is being fetched right now. */
  running: z.string().nullable(),
})
export type WebCertificates = z.infer<typeof webCertificates>

const field = z.strictObject({ name: z.string(), about: z.string() })
export const dnsProviders = z.strictObject({
  version: z.string(),
  providers: z.array(
    z.strictObject({
      ...{ code: z.string(), name: z.string(), fields: z.array(field), more: z.array(field) },
    }),
  ),
})
export type DnsProviders = z.infer<typeof dnsProviders>

export const newCertificate = z.strictObject({
  name: certificateId,
  names: z.array(siteName).min(1).max(100),
  how: z.enum(['dns', 'http']),
})
export type NewCertificate = z.infer<typeof newCertificate>
