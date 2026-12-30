import {
  webChanges,
  webDraft,
  webPreview,
  webReplies,
  webServer,
  webWish,
  type WebWish,
} from '@let-there-be/shared'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import { agentStatus, askAgent } from '../agent.ts'
import { action, connector, read, type ConnectionContext } from '../contract.ts'
import {
  answering,
  changesOf,
  logged,
  nothing,
  overview,
  pastAll,
  pastOne,
  repliesOf,
  serverOf,
  tested,
} from './answers.ts'
import { certificateActions, certificateReads, certificatesOf, troublesOf } from './certificates.ts'
import { draftOf } from './draft.ts'

const config = z.strictObject({})
type Config = z.infer<typeof config>
type Context = ConnectionContext<Config>

const none = z.strictObject({})
const sites = 'sites'
const id = z.string().regex(/^[\w.-]{1,64}$/)
const waiting = z.strictObject({ id })
const lines = z.strictObject({ lines: z.array(z.string()) })
const place = z.strictObject({ path: z.string().max(400) })

const look = (context: Context) => askAgent(context, { path: '/nginx' }, overview)
const pastOf = async (context: Context, change: string) =>
  (await askAgent(context, { path: `/nginx/changes/${change}` }, pastOne)).files

async function preview(context: Context, wish: WebWish) {
  const [now, past] = await Promise.all([
    look(context),
    'before' in wish ? pastOf(context, wish.before) : [],
  ])
  const draft = draftOf(now, wish, past)
  const { works, sayings } = await askAgent(
    context,
    { method: 'POST', path: '/nginx/test', body: bodyOf(draft) },
    tested,
  )
  const textAt = (path: string) => now.files.find((one) => one.path === path)?.text ?? null
  return {
    ...{ works, sayings },
    files: draft.files.map((one) => ({ ...one, before: textAt(one.path) })),
  }
}

const bodyOf = ({ files }: z.infer<typeof webDraft>) => ({
  // Over there, a text that is missing means that there is none.
  files: files.map(({ text, ...rest }) => ({ ...rest, ...(text !== null && { text }) })),
})

/** NGINX as it comes, looked after by our agent on its machine (docs/services/nginx.md). */
export const nginx = connector<Config>({
  id: 'nginx',
  accounts: ['shared'],
  behindAgent: true,
  // One area: whoever writes one file of NGINX decides about all of them.
  areas: [
    {
      id: sites,
      objects: false,
      actions: [
        ...['config.change', 'config.keep', 'config.back', 'server.start'],
        ...certificateActions.map((one) => one.id),
      ],
    },
  ],
  config,
  credentials: [{ id: 'secret', secret: true }],
  every: () => ({ watched: 10, otherwise: 60 }),
  health: async (context) => {
    const { version, modules } = await askAgent(context, { path: '/status' }, agentStatus)
    if (!modules.includes('nginx')) throw new Problem('unsupported_version')
    return { version, agent: version, troubles: troublesOf(await certificatesOf(context)) }
  },
  reads: [
    ...certificateReads,
    read({
      ...{ id: 'server', area: sites, query: none, reply: webServer },
      forModel:
        'Lists the websites of NGINX: their names, which app they lead to, their certificate, and whether NGINX runs.',
      run: async (context: Context) => serverOf(await look(context)),
    }),
    read({
      ...{ id: 'replies', area: sites, slow: true, query: none, reply: webReplies },
      forModel: 'Asks every website of NGINX and every app behind it whether it answers right now.',
      run: async (context: Context) =>
        repliesOf(await askAgent(context, { path: '/nginx/replies', slow: true }, answering)),
    }),
    read({
      ...{ id: 'file', area: sites, need: 'manage', query: place },
      reply: z.strictObject({ text: z.string().nullable(), digest: z.string() }),
      run: async (context: Context, { path }) => {
        const found = (await look(context)).files.find((one) => one.path === path)
        if (!found) throw new Problem('not_found')
        return { text: found.text, digest: found.digest }
      },
    }),
    read({
      ...{ id: 'log', area: sites, need: 'manage', query: place, reply: lines },
      run: (context: Context, { path }) =>
        askAgent(context, { path: `/nginx/log?path=${encodeURIComponent(path)}` }, logged),
    }),
    read({
      ...{ id: 'changes', area: sites, query: none, reply: webChanges },
      run: async (context: Context) =>
        changesOf(await askAgent(context, { path: '/nginx/changes' }, pastAll)),
    }),
    read({
      ...{ id: 'preview', area: sites, need: 'manage', slow: true },
      ...{ query: webWish, reply: webPreview, run: preview },
    }),
  ],
  actions: [
    ...certificateActions,
    action({
      ...{ id: 'config.change', area: sites, need: 'manage', level: 2 },
      input: webDraft,
      object: ({ files }) => files.at(-1)?.path ?? '',
      run: async (context: Context, draft) => {
        const body = bodyOf(draft)
        await askAgent(context, { method: 'PUT', path: '/nginx', body, slow: true }, nothing)
      },
    }),
    ...(['keep', 'back'] as const).map((answer) =>
      action({
        ...{ id: `config.${answer}`, area: sites, need: 'manage', level: 1 },
        input: waiting,
        object: () => 'nginx',
        run: async (context: Context, { id: change }) => {
          const path = `/changes/${change}/${answer === 'keep' ? 'keep' : 'rollback'}`
          await askAgent(context, { method: 'POST', path }, nothing)
        },
      }),
    ),
    action({
      ...{ id: 'server.start', area: sites, need: 'manage', level: 1 },
      ...{ input: none, object: () => 'nginx' },
      run: async (context: Context) => {
        await askAgent(context, { method: 'POST', path: '/nginx/start' }, nothing)
      },
    }),
  ],
})
