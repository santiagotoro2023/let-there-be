// What Ollama can do and what can be set in it, read from its own source at one version, so that
// nothing in docs/coverage/ollama.md rests on memory (D73). Run by hand for a new version:
//   node scripts/coverage/ollama.mjs 0.40.26
// Then scripts/check-coverage.mjs says which lines are missing.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const version = process.argv[2]
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error('Which version? For example 0.40.26')

const read = async (path) => {
  const reply = await fetch(`https://raw.githubusercontent.com/ollama/ollama/v${version}/${path}`)
  if (!reply.ok) throw new Error(`${path}: ${String(reply.status)}`)
  return reply.text()
}
const [routes, config, types] = await Promise.all(
  ['server/routes.go', 'envconfig/config.go', 'api/types.go'].map(read),
)
const all = (text, pattern) => [...text.matchAll(pattern)].map((found) => found[1])
const sorted = (list) => [...new Set(list)].sort()

/** The names a Go struct has in JSON. */
const fieldsOf = (name) => {
  const body = new RegExp(`^type ${name} struct \\{\\n([\\s\\S]*?)^\\}`, 'm').exec(types)?.[1]
  if (!body) throw new Error(`api/types.go has no ${name} any more`)
  return all(body, /`json:"([a-z_]+)/g)
}

const found = {
  version,
  calls: sorted(
    [...routes.matchAll(/^\s*r\.(GET|POST|PUT|PATCH|DELETE)\("([^"]+)"/gm)].map(
      ([, method, path]) => `${method} ${path}`,
    ),
  ),
  parameters: sorted([...fieldsOf('Options'), ...fieldsOf('Runner')]),
  chat: sorted(fieldsOf('ChatRequest')),
  create: sorted(fieldsOf('CreateRequest')),
  // Both ways the source reads its environment, because its own list leaves some out.
  environment: sorted([
    ...all(config, /"([A-Z][A-Z\d_]+)":\s*\{/g),
    ...all(config, /ret\["([A-Z][A-Z\d_]+)"\]/g),
    ...all(config, /(?:String|Bool|BoolWithDefault|Uint|Uint64|Var)\("([A-Z][A-Z\d_]+)"/g),
  ]),
}
for (const [part, names] of Object.entries(found)) {
  if (names.length === 0) throw new Error(`Found nothing for ${part}. Did the source change?`)
}
writeFileSync(
  fileURLToPath(new URL('../../docs/coverage/ollama.json', import.meta.url)),
  `${JSON.stringify(found, null, 2)}\n`,
)
