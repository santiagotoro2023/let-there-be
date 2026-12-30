import {
  addressWish,
  agentReport,
  freeAddress,
  hostReport,
  newPairing,
  newPlace,
  pairing,
} from '@let-there-be/shared'
import { z } from 'zod'
import type { Core } from '../../core/core.ts'
import type { Hosts } from '../../core/hosts.ts'
import { findFree } from '../../core/neighbours.ts'
import { placeInput, type PlaceInput } from '../../core/placing.ts'
import { may } from '../../core/rights.ts'
import type { TaskKind, Tasks } from '../../core/tasks.ts'
import { Problem } from '../../problem.ts'
import { addRoute, type Routes } from '../route.ts'

const params = z.strictObject({ id: z.string().max(64) })

/** Connecting a Proxmox host, or a machine with our agent, with one line in its shell. */
export function hostRoutes(
  routes: Routes,
  {
    core,
    hosts,
    placing,
    tasks,
  }: { core: Core; hosts: Hosts; placing: TaskKind<PlaceInput>; tasks: Tasks },
): void {
  addRoute(routes, {
    method: 'POST',
    path: '/api/hosts/places',
    log: ({ body }) => ({ kind: 'host.placed', app: body.host, thing: body.name }),
    access: 'admin',
    fresh: true,
    body: newPlace,
    reply: z.strictObject({ task: z.string() }),
    handle: ({ viewer, body }) => {
      const { host: app, name } = body
      // The same as by hand, because it does the same.
      const what = { app, area: 'machines', need: 'manage', action: 'machine.make' } as const
      if (!may(viewer.rights, { ...what, objects: [`new/${name}`] })) throw new Problem('forbidden')
      return { task: tasks.begin(placing, placeInput(core, body), viewer.user.id) }
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/hosts/free-address',
    log: false,
    access: 'admin',
    body: addressWish,
    reply: freeAddress,
    handle: async ({ body: { network, gateway } }) => ({
      address: (await findFree(network, [gateway])) ?? null,
    }),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/hosts/pairings',
    log: 'host.pairing',
    access: 'admin',
    // The line can give away what an admin may do here.
    fresh: true,
    body: newPairing,
    reply: pairing,
    handle: ({ body, request }) => hosts.begin(body, request.lookAgain),
  })
  addRoute(routes, {
    method: 'GET',
    path: '/api/hosts/pairings/:id',
    access: 'admin',
    params,
    reply: pairing,
    handle: ({ params: { id } }) => hosts.find(id),
  })
  // The rest is called by the host. The code in the address is what lets it in.
  addRoute(routes, {
    method: 'GET',
    path: '/api/hosts/pairings/:id/script',
    access: 'anyone',
    params,
    reply: z.string(),
    handle: ({ params: { id }, reply }) => {
      void reply.type('text/plain; charset=utf-8')
      return hosts.script(id)
    },
  })
  addRoute(routes, {
    method: 'GET',
    path: '/api/hosts/pairings/:id/agent-:arch',
    access: 'anyone',
    params: params.extend({ arch: z.enum(['amd64', 'arm64']) }),
    reply: z.instanceof(Buffer),
    handle: ({ params: { id, arch }, reply }) => {
      void reply.type('application/octet-stream')
      return hosts.agent(id, arch)
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/hosts/pairings/:id',
    // Written down as what the admin has done who asked for the line.
    log: false,
    access: 'anyone',
    params,
    body: z.union([hostReport, agentReport]),
    reply: z.strictObject({}),
    handle: async ({ params: { id }, body, visitor }) => {
      await hosts.join(id, body, visitor.address)
      return {}
    },
  })
}
