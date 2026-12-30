import { tileSettings } from '@let-there-be/shared'
import { Problem } from '../../problem.ts'
import { connector } from '../contract.ts'

/** A page to sign in is a sign of life. */
const isAlive = (status: number): boolean =>
  (status >= 200 && status < 400) || status === 401 || status === 403

/** Any web app: whether it answers, and a link (docs/CONNECTORS.md, "Tile"). */
export const tile = connector({
  id: 'tile',
  accounts: ['shared'],
  areas: [],
  config: tileSettings,
  every: ({ minutes = 1 }) => ({ watched: minutes * 60, otherwise: minutes * 60 }),
  health: async ({ http, address, config: { expected }, signal }) => {
    let status: number
    try {
      ;({ status } = await http.send(address, { signal }))
    } catch (error) {
      // It sends visitors to a sign-in somewhere else. So it is there.
      if (error instanceof Problem && error.body.detail === 'other_host') return undefined
      throw error
    }
    if (!(expected?.includes(status) ?? isAlive(status))) {
      throw new Problem('unreachable', { detail: `status ${String(status)}` })
    }
    return undefined
  },
})
