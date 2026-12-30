// Writes down what a real Ollama says, for the fake. Only against one that holds nothing but
// `qwen3:0.6b` (docs/TESTING.md): node fakes/ollama/record.ts http://127.0.0.1:11434
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const base = process.argv[2]
if (!base) throw new Error('Which address?')

const ask = async (path: string, body?: object): Promise<Record<string, unknown>> => {
  const reply = await fetch(new URL(path, base), {
    ...(body && { method: 'POST', body: JSON.stringify(body) }),
  })
  return (await reply.json()) as Record<string, unknown>
}
/** The whole licence and the description of every tensor are thousands of lines. */
const short = (text: unknown) => String(text).split('\n').slice(0, 12).join('\n')

const model = 'qwen3:0.6b'
const show = await ask('/api/show', { model })
const kept = Object.fromEntries(
  Object.entries(show).flatMap(([key, value]) => {
    if (key === 'tensors') return []
    if (key === 'license') return [[key, short(value)]]
    if (key === 'licenses') return [[key, (value as unknown[]).map(short)]]
    if (key === 'modelfile') return [[key, short(value)]]
    return [[key, value]]
  }),
)
const answers = {
  version: await ask('/api/version'),
  tags: await ask('/api/tags'),
  show: kept,
  suggestions: await ask('/api/experimental/model-recommendations'),
}
for (const [name, answer] of Object.entries(answers)) {
  writeFileSync(
    join(import.meta.dirname, 'answers', `${name}.json`),
    `${JSON.stringify(answer, null, 2)}\n`,
  )
}
