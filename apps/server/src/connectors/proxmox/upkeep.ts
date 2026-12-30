import type { HostSource, HostSources } from '@let-there-be/shared'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import { ask, nothing, path } from './api.ts'
import type { Context } from './machines.ts'

/** Where a host gets its updates from, and what its pages prove themselves with. */

const yes = z.union([z.boolean(), z.number()]).transform(Boolean)
const repositories = z.object({
  digest: z.string(),
  files: z
    .array(
      z.object({
        path: z.string(),
        repositories: z.array(
          z.object({
            Enabled: yes,
            URIs: z.array(z.string()).default([]),
            Suites: z.array(z.string()).default([]),
            Components: z.array(z.string()).default([]),
          }),
        ),
      }),
    )
    .default([]),
  infos: z
    .array(
      z.object({
        path: z.string(),
        index: z.coerce.number(),
        kind: z.string(),
        message: z.string(),
      }),
    )
    .default([]),
  errors: z.array(z.object({ path: z.string(), error: z.string() })).default([]),
  'standard-repos': z.array(
    z.object({
      ...{ handle: z.string(), name: z.string(), description: z.string().default('') },
      /** Missing: the host does not have it. */
      status: yes.optional(),
    }),
  ),
})
const subscription = z.object({ status: z.string() })

const sourcesAt = (node: string) => path`/nodes/${node}/apt/repositories`
/** They answer only with a paid subscription. */
const isPaid = ({ parts, address }: Pick<HostSource, 'parts' | 'address'>) =>
  address.includes('enterprise.proxmox.com') || parts.includes('pve-enterprise')

export async function readSources(context: Context, node: string): Promise<HostSources> {
  const [found, { status }] = await Promise.all([
    ask(context, { path: sourcesAt(node) }, repositories),
    ask(context, { path: path`/nodes/${node}/subscription` }, subscription),
  ])
  const sources = found.files.flatMap((file) =>
    file.repositories.map((one, index): HostSource => {
      const said = found.infos.filter((info) => info.path === file.path && info.index === index)
      const source = { address: one.URIs.join(' '), parts: one.Components.join(' ') }
      return {
        ...{ path: file.path, index, ...source, suites: one.Suites.join(' ') },
        ...{ enabled: one.Enabled, paid: isPaid(source) },
        origin: said.find(({ kind }) => kind === 'origin')?.message ?? '',
        warnings: said.filter(({ kind }) => kind === 'warning').map(({ message }) => message),
      }
    }),
  )
  return {
    ...{ digest: found.digest, sources },
    offers: found['standard-repos']
      .filter((one) => one.status === undefined)
      .map(({ handle, name, description }) => ({ handle, name, text: description })),
    problems: found.errors.map(({ path: file, error }) => `${file}: ${error}`),
    // Its updates come from where only customers get in.
    stuck: status !== 'active' && sources.some(({ enabled, paid }) => enabled && paid),
  }
}

export const switchSource = (
  context: Context,
  {
    node,
    path: file,
    index,
    enabled,
    digest,
  }: { node: string; path: string; index: number; enabled: boolean; digest?: string | undefined },
) =>
  ask(
    context,
    {
      ...{ method: 'POST', path: sourcesAt(node) },
      values: { path: file, index, enabled, ...(digest && { digest }) },
    },
    nothing,
  )

export const addSource = (
  context: Context,
  { node, handle, digest }: { node: string; handle: string; digest?: string | undefined },
) =>
  ask(
    context,
    { method: 'PUT', path: sourcesAt(node), values: { handle, ...(digest && { digest }) } },
    nothing,
  )

/**
 * For a host without a subscription: its updates come from where everybody gets in. For Ceph only
 * the version that the host is set up for.
 */
export async function useFreeSources(context: Context, node: string): Promise<void> {
  const { sources } = await readSources(context, node)
  const paid = sources.filter((one) => one.paid && one.enabled)
  // First the free one: if that fails, the host is as it was.
  await freeOne(context, node, 'no-subscription', '/debian/pve', 'pve-no-subscription')
  for (const { address } of paid) {
    const [, ceph] = /\/(ceph-[a-z]+)/.exec(address) ?? []
    if (ceph) await freeOne(context, node, `${ceph}-no-subscription`, ceph, 'no-subscription')
  }
  for (const { path: file, index } of paid) {
    await switchSource(context, { node, path: file, index, enabled: false })
  }
}

/** Switches on the one that is there, or adds it. */
async function freeOne(
  context: Context,
  node: string,
  handle: string,
  address: string,
  part: string,
) {
  const { sources, offers } = await readSources(context, node)
  if (offers.some((one) => one.handle === handle)) return addSource(context, { node, handle })
  const known = sources.find(
    (one) => one.address.includes(address) && one.parts.split(' ').includes(part),
  )
  if (!known) throw new Problem('unsupported_version', { detail: handle })
  if (known.enabled) return null
  return switchSource(context, { node, path: known.path, index: known.index, enabled: true })
}

const certificates = z.array(z.object({ filename: z.string(), fingerprint: z.string() }))
/** The one that somebody has given it counts before the one that Proxmox has made. */
const own = 'pveproxy-ssl.pem'
const first = 'pve-ssl.pem'

async function fingerprints(context: Context, node: string) {
  const all = await ask(context, { path: path`/nodes/${node}/certificates/info` }, certificates)
  const of = (name: string) => all.find(({ filename }) => filename === name)?.fingerprint
  return { given: of(own), made: of(first) }
}

/** We hold on to the certificate of a host. Whoever changes it from here has not become another one. */
export async function setCertificate(
  context: Context,
  { node, certificates: chain, key }: { node: string; certificates: string; key: string },
): Promise<void> {
  const { given, made } = await fingerprints(context, node)
  const values = { certificates: chain, key, force: true, restart: true }
  const { fingerprint } = await ask(
    context,
    { method: 'POST', path: path`/nodes/${node}/certificates/custom`, values },
    z.object({ fingerprint: z.string() }),
  )
  const before = given ?? made
  if (before) context.reissued(before, fingerprint)
}

export async function removeCertificate(context: Context, node: string): Promise<void> {
  const { given, made } = await fingerprints(context, node)
  if (!given) throw new Problem('not_found')
  await ask(
    context,
    {
      ...{ method: 'DELETE', path: path`/nodes/${node}/certificates/custom` },
      values: { restart: true },
    },
    nothing,
  )
  if (made) context.reissued(given, made)
}
