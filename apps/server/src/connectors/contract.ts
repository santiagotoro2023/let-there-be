import type { z } from 'zod'
import type { Http } from '../core/http.ts'

/** What a connector gets to work with. Never the request of a person: rights are not its business. */
export interface ConnectionContext<Config> {
  http: Http
  /** The address with its path. `http` does not leave its host. */
  address: URL
  config: Config
  signal: AbortSignal
}

/** A part of a service that rights can be given for (docs/SECURITY.md section 4). */
export interface Area {
  id: string
  /** Whether a right can be about one single thing in it. */
  objects: boolean
  /** Single actions that can be allowed or forbidden, besides `see`, `use` and `manage`. */
  actions: readonly string[]
}

/** Everything the app knows about one kind of service (docs/CONNECTORS.md). */
export interface Connector<Config = unknown> {
  id: string
  /** Which modes it supports. The first is the default. */
  accounts: readonly ['shared' | 'perPerson', ...('shared' | 'perPerson')[]]
  areas: readonly Area[]
  /** What it wants to know besides the address. Nothing secret. */
  config: z.ZodType<Config>
  /** Seconds between two questions, while somebody has a page open and otherwise. */
  every: (config: Config) => { watched: number; otherwise: number }
  /** One cheap call. Throws a `Problem` if the service is not well. */
  health: (context: ConnectionContext<Config>) => Promise<void>
}

/** For the list of all: from here on nobody has to know what each one wants to know. */
export const connector = <Config>(own: Connector<Config>): Connector => {
  const { config, every, health, ...rest } = own
  return {
    ...rest,
    config,
    every: (given) => every(config.parse(given)),
    health: (context) => health({ ...context, config: config.parse(context.config) }),
  }
}
