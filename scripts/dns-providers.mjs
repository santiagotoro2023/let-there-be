// Asks lego what it wants to know for each DNS provider, and writes it down for the pages of NGINX.
// Run it after every new version of lego: node scripts/dns-providers.mjs <path of lego>
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const [, , lego] = process.argv
if (!lego) throw new Error('node scripts/dns-providers.mjs <path of lego>')
const ask = (...args) => execFileSync(lego, args, { encoding: 'utf8' })
const codes = ask('dnshelp', '--help')
  .match(/DNS code: (.*)/)[1]
  .split(', ')
  // One runs any program, the other waits for somebody at the keyboard. The agent refuses both.
  .filter((code) => code !== 'exec' && code !== 'manual')

const fieldsIn = (text = '') =>
  [...text.matchAll(/^\s+- "([A-Z][A-Z0-9_]*)":\s*(.*)$/gm)]
    .map(([, name, about]) => ({
      name,
      about: about
        .replace(/\s*\(since v[\d.]+\)/i, '')
        // About a way of giving it that nobody has here.
        .replace(/\s*\([^()]*_FILE[^()]*\)/, '')
        .replace(/^Managed by the AWS client\. /, '')
        .trim(),
    }))
    // Another name for one that is here already, or a file on that machine.
    .filter(({ name, about }) => !/^alias /i.test(about) && !/_(FILE|PATH)$/.test(name))

// Several ways to prove who one is, of which one is enough. The others are behind "All options".
const enough = {
  cloudflare: ['CF_DNS_API_TOKEN'],
  gandiv5: ['GANDIV5_PERSONAL_ACCESS_TOKEN'],
  ovh: ['OVH_ENDPOINT', 'OVH_APPLICATION_KEY', 'OVH_APPLICATION_SECRET', 'OVH_CONSUMER_KEY'],
  route53: ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION'],
}
// With this one alone, it needs both: https://go-acme.github.io/lego/dns/cloudflare/
const better = { CF_DNS_API_TOKEN: 'API token with Zone:Read and DNS:Edit permission' }

const sorted = (code, fields, more) => {
  const wanted = enough[code]?.map((name) => {
    const field = fields.find((one) => one.name === name)
    if (!field) throw new Error(`${code} no longer has ${name}`)
    return { ...field, about: better[name] ?? field.about }
  })
  if (!wanted) return { fields, more }
  return {
    fields: wanted,
    more: [...fields.filter(({ name }) => !enough[code].includes(name)), ...more],
  }
}

const providers = codes.map((code) => {
  const text = ask('dnshelp', '--code', code)
  const [, credentials, more] = text.split(/^(?:Credentials|Additional Configuration):$/m)
  const hasCredentials = /^Credentials:$/m.test(text)
  return {
    code,
    name: text.match(/^Configuration for (.*)\.$/m)?.[1] ?? code,
    ...sorted(
      code,
      fieldsIn(hasCredentials ? credentials : ''),
      fieldsIn(hasCredentials ? more : credentials),
    ),
  }
})
const version = ask('--version').match(/version (\S+)/)[1]
const file = fileURLToPath(
  new URL('../apps/server/src/connectors/nginx/providers.json', import.meta.url),
)
writeFileSync(file, `${JSON.stringify({ version, providers })}\n`)
console.log(`${String(providers.length)} providers of lego ${version}`)
