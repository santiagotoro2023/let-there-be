import { internetChecks, networks, networksView, zoneChange, zones } from '@let-there-be/shared'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'
import { changeRanges, changeZone, checkInternet, type Arrival } from '../../core/networks.ts'
import { getSetting, networkSettings } from '../../core/settings.ts'
import { addRoute, type Routes } from '../route.ts'
import { nothing } from './session.ts'

/** Which networks count as which zone, and what is allowed from there. */
export function networkRoutes(routes: Routes, proxies: readonly string[]): void {
  const { core } = routes
  const arrivalOf = ({ caller }: FastifyRequest): Arrival => ({ caller, proxies })

  addRoute(routes, {
    method: 'GET',
    path: '/api/networks',
    access: 'admin',
    reply: networksView,
    handle: ({ visitor: { address, zone } }) => ({
      networks: getSetting(core, networkSettings),
      here: { address, zone },
      name: core.origin.hostname,
    }),
  })
  addRoute(routes, {
    method: 'GET',
    path: '/api/networks/checks',
    access: 'admin',
    reply: internetChecks,
    handle: ({ request }) => checkInternet(core, arrivalOf(request)),
  })
  addRoute(routes, {
    method: 'PATCH',
    path: '/api/networks/ranges',
    log: ({ body }) => ({
      kind: 'networks.ranges',
      details: { home: body.home.join(', '), vpn: body.vpn.join(', ') },
    }),
    access: 'admin',
    fresh: true,
    body: networks.shape.ranges,
    reply: nothing,
    handle: ({ viewer, body, request }) => {
      changeRanges(core, viewer, arrivalOf(request), body)
      return {}
    },
  })
  addRoute(routes, {
    method: 'PATCH',
    path: '/api/networks/zones/:zone',
    log: ({ params, body }) => ({
      kind: 'networks.rules',
      details: { zone: params.zone, ...body },
    }),
    confirm: {
      action: 'internet.open',
      level: 3,
      object: ({ params, body }) => (params.zone === 'internet' && body.open ? '' : undefined),
      // The address that everybody can then reach.
      nameOf: () => core.origin.hostname,
    },
    access: 'owner',
    fresh: true,
    params: z.strictObject({ zone: z.enum(zones) }),
    body: zoneChange,
    reply: nothing,
    handle: async ({ viewer, params, body, request }) => {
      await changeZone(core, viewer, arrivalOf(request), params.zone, body)
      return {}
    },
  })
}
