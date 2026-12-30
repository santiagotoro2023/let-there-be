import { randomUUIDv7 } from 'node:crypto'
import type { ChatStep } from '@let-there-be/shared'
import { z } from 'zod'
import type { WebPage, WebResult } from '../connectors/contract.ts'
import { Problem } from '../problem.ts'
import { checked, foreign, schemaOf, useTool, type Tool, type Tools } from './toolbox.ts'

const words = z.strictObject({ query: z.string().trim().min(1).max(400) })
const page = z.strictObject({ url: z.string().max(2000).describe('An address from web_search') })

const addresses = /https?:\/\/[^\s<>"')\]]+/g
/** The same address, however it is written. Nothing if it is none that a browser would open. */
const plain = (address: string): string | undefined => {
  const url = URL.parse(address)
  return url && ['http:', 'https:'].includes(url.protocol) ? url.href : undefined
}

interface Web {
  search: (query: string) => Promise<WebResult[]>
  open: (url: string) => Promise<WebPage>
}

/**
 * Searches the web for a chat in which somebody has switched that on (docs/SECURITY.md section 9).
 * It opens only what a search has found or the person has written. Otherwise a page could talk the
 * model into an address that carries off what was said here.
 */
export class WebTools implements Tools {
  readonly #web: Web
  readonly #known: Set<string>

  /** @param said What the person has written in this chat. */
  constructor(web: Web, said: readonly string[]) {
    this.#web = web
    this.#known = new Set(
      said.flatMap((text) => text.match(addresses) ?? []).flatMap((one) => plain(one) ?? []),
    )
  }

  readonly #tools: readonly Tool[] = [
    {
      name: 'web_search',
      description: 'Searches the web. Gives back titles, addresses and a part of each page.',
      input: schemaOf(words),
      begin: (input) => step('web_search', checked(words, input).query),
      run: async (input) => {
        const results = await this.#web.search(checked(words, input).query)
        for (const { url } of results) this.#known.add(plain(url) ?? url)
        return { text: foreign('the web', results) }
      },
    },
    {
      name: 'web_open',
      description: 'Reads one page that web_search has found, or whose address the person wrote.',
      input: schemaOf(page),
      begin: (input) => {
        const url = URL.parse(checked(page, input).url)
        return step('web_open', url ? `${url.host}${url.pathname}` : '')
      },
      run: async (input) => {
        const url = plain(checked(page, input).url)
        if (!url || !this.#known.has(url)) {
          throw new Problem('forbidden', { detail: 'only addresses from web_search' })
        }
        return { text: foreign(url, await this.#web.open(url)) }
      },
    },
  ]

  offers = () => this.#tools.map(({ name, description, input }) => ({ name, description, input }))

  run: Tools['run'] = async (call, show) => {
    const outcome = await useTool(this.#tools, call, show)
    // Nothing the model could do about it, but somebody can.
    const { problem } = outcome
    return problem?.body.code === 'conflict' ? { ...outcome, stop: problem } : outcome
  }
}

const step = (tool: string, about: string): Extract<ChatStep, { type: 'read' }> => ({
  ...{ type: 'read', id: randomUUIDv7(), tool, app: null, state: 'running' },
  about: about.slice(0, 200),
})

/** What the model is told when it may search. Without the date it looks for what was new long ago. */
export const webIntroduction = (now: Date): string =>
  `Today is ${now.toISOString().slice(0, 10)}. You can search the web with web_search and read pages with web_open. Do so when the answer depends on facts that may have changed or that you do not know for certain. Name the pages you used, as Markdown links.`
