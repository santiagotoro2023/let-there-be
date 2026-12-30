import { agentReport, hostReport, newPairing, pairing } from '@let-there-be/shared'
import { z } from 'zod'
import type { Hosts } from '../../core/hosts.ts'
import { addRoute, type Routes } from '../route.ts'

const params = z.strictObject({ id: z.string().max(64) })

/** Connecting a Proxmox host, or a machine with our agent, with one line in its shell. */
export function hostRoutes(routes: Routes, hosts: Hosts): void {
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
