import { z } from 'zod'
import { Problem } from '../problem.ts'
import type { ConnectionContext } from './contract.ts'

type Context = Pick<ConnectionContext<unknown>, 'http' | 'address' | 'signal' | 'credentials'>

const refusal = z.object({
  code: z.enum([
    ...['invalid', 'not_found', 'conflict', 'refused', 'forbidden', 'credential_rejected'],
    ...['unreachable', 'internal'],
  ] as const),
  detail: z.string().optional(),
})

/** Asks our own program on another machine (docs/AGENT.md). It speaks as we do, also when it refuses. */
export async function askAgent<Answer>(
  { http, address, signal, credentials }: Context,
  {
    method = 'GET',
    path,
    body,
    slow = false,
  }: { method?: string; path: string; body?: unknown; slow?: boolean },
  schema: z.ZodType<Answer>,
): Promise<Answer> {
  const answer = await http.send(new URL(`/v1${path}`, address), {
    method,
    headers: {
      authorization: `Bearer ${credentials.secret ?? ''}`,
      ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
    ...{ signal, slow },
  })
  let value: unknown
  try {
    value = JSON.parse(answer.body.toString())
  } catch {
    // Something answers there, but it is not our agent, or one from before this call existed.
    throw new Problem('unsupported_version')
  }
  if (answer.status >= 300) {
    const said = refusal.safeParse(value)
    if (!said.success) throw new Problem('unsupported_version')
    const { code, detail } = said.data
    if (code === 'internal') throw new Problem('unreachable', { detail: 'agent_failed' })
    throw new Problem(code, detail ? { detail } : {})
  }
  const result = schema.safeParse(value)
  if (!result.success) throw new Problem('unsupported_version', {}, { cause: result.error })
  return result.data
}

export const agentStatus = z.object({
  version: z.string(),
  modules: z.array(z.string()),
  machine: z.string(),
})
