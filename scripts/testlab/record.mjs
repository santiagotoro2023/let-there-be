#!/usr/bin/env node
// Records what the fake Proxmox answers with, from the one in the test lab (docs/TESTLAB.md):
// how it describes its own calls, and what stands in its lists. Needs .testlab/whole.token.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '../..')
const answers = join(root, 'fakes/proxmox/answers')
const lists = readFileSync(join(root, 'apps/server/src/connectors/proxmox/lists.ts'), 'utf8')
const address = 'https://172.30.77.10:8006'
const node = 'let-there-be-test'

function get(path) {
  const token = readFileSync(join(root, '.testlab/whole.token'), 'utf8').trim()
  // The key goes in through the standard input, so that no list of processes shows it.
  const { stdout } = spawnSync(
    'curl',
    ['--silent', '--insecure', '--max-time', '30', '--config', '-', address + path],
    { input: `header = "Authorization: PVEAPIToken=${token}"`, maxBuffer: 64 * 1024 * 1024 },
  )
  return stdout.toString()
}

const script = get('/pve-docs/api-viewer/apidoc.js')
const start = script.indexOf('[')
const tree = JSON.parse(script.slice(start, script.indexOf('\n;', start)))

// Every path that lists.ts names, with what is right below it, and the settings of machines.
const named = [...lists.matchAll(/['`]((?:\$\{node\}|\/)[^'`\s]+)['`]/g)].map(([, path]) =>
  path.replace('${node}', '/nodes/{node}'),
)
const plain = (path) => path.replace(/\{[^}]+\}/g, '{}')
const wanted = new Set([
  ...named.map(plain),
  ...['smtp', 'sendmail', 'gotify', 'webhook'].flatMap((type) => [
    `/cluster/notifications/endpoints/${type}`,
    `/cluster/notifications/endpoints/${type}/{}`,
  ]),
  ...['zones', 'vnets', 'vnets/{}/subnets', 'controllers', 'ipams', 'dns'].flatMap((what) => [
    `/cluster/sdn/${what}`,
    `/cluster/sdn/${what}/{}`,
  ]),
  ...['qemu', 'lxc'].flatMap((type) => [
    `/nodes/{}/${type}/{}/config`,
    ...['options', 'rules', 'rules/{}', 'ipset', 'ipset/{}', 'ipset/{}/{}'].map(
      (what) => `/nodes/{}/${type}/{}/firewall/${what}`,
    ),
    ...['aliases', 'aliases/{}'].map((what) => `/nodes/{}/${type}/{}/firewall/${what}`),
  ]),
  // What choices.ts offers in forms.
  ...['/cluster/notifications/targets', '/cluster/firewall/macros', '/nodes/{}/hardware/usb'],
  // What a backup job can be told when it runs at once.
  '/nodes/{}/vzdump',
])
const kept = []
const walk = (places) => {
  for (const { path, info = {}, children = [] } of places) {
    if (wanted.has(plain(path))) {
      kept.push({
        path,
        info: Object.fromEntries(
          Object.entries(info).map(([method, { parameters }]) => [method, { parameters }]),
        ),
      })
    }
    walk(children)
  }
}
walk(tree)
writeFileSync(join(answers, 'settings.json'), JSON.stringify(kept))

const readable = kept
  .filter(
    ({ path, info }) =>
      info.GET &&
      !/\{(?!node\})/.test(path) &&
      !['/cluster/sdn', '/access/permissions'].includes(path),
  )
  .map(({ path }) => path)
const found = {}
for (const path of readable) {
  const { data } = JSON.parse(get(`/api2/json${path.replace('{node}', node)}`))
  const isEmpty = data === null || (Array.isArray(data) && data.length === 0)
  if (!isEmpty) found[path] = data
}
// What only the tests need there does not belong into the picture.
found['/access/users'] = found['/access/users'].filter(({ userid }) => userid !== 'tests-whole@pve')
found['/access/acl'] = found['/access/acl'].filter(
  ({ ugid }) => !ugid.startsWith('tests-whole@pve'),
)
// Enough to see how they look.
found['/nodes/{node}/apt/update'] = found['/nodes/{node}/apt/update'].slice(0, 6)
writeFileSync(join(answers, 'lists.json'), JSON.stringify(found))

// What a storage can be made of. `scripts/testlab/shares.sh` puts it there. Nothing is at .9.
const scan = (what) => JSON.parse(get(`/api2/json/nodes/${node}/scan/${what}`))
const at = (host) => ({
  nfs: scan(`nfs?server=172.30.77.${host}`),
  cifs: scan(`cifs?server=172.30.77.${host}`),
  iscsi: scan(`iscsi?portal=172.30.77.${host}`),
  nvmeof: scan(`nvmeof?portal=172.30.77.${host}`),
})
const own = { lvm: scan('lvm'), lvmthin: scan('lvmthin?vg=pve'), zfs: scan('zfs') }
const finds = { there: { ...at(10), ...own }, silent: { ...at(9), lvmthin: scan('lvmthin?vg=no') } }
writeFileSync(join(answers, 'finds.json'), JSON.stringify(finds))

// The machine that Let There Be was installed in, seen from inside.
const agent = ['get-fsinfo', 'get-osinfo', 'network-get-interfaces'].map((what) => [
  what,
  JSON.parse(get(`/api2/json/nodes/${node}/qemu/100/agent/${what}`)).data,
])
writeFileSync(join(answers, 'agent.json'), JSON.stringify(Object.fromEntries(agent)))
console.log(`${kept.length} calls, ${Object.keys(found).length} lists`)
