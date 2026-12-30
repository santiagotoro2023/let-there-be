import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type {
  HostChoice,
  HostChoiceKind,
  HostEntry,
  HostImage,
  HostList,
  HostListKind,
  HostSources,
  Machine,
  MachineBackup,
  MachineDetails,
  MachineGuard,
  MachineListKind,
  NewMachine,
  Task,
  TaskDetails,
} from '@let-there-be/shared'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { saveCredentials } from '../../core/credentials.ts'
import {
  addConnection,
  setUpOwner,
  startTestServer,
  type Browser,
  type TestServer,
} from '../../testing/server.ts'
import { makeCertificate } from '../../testing/certificate.ts'
import type { ProxmoxAt } from './suite.ts'

const node = 'let-there-be-test'
interface Case {
  kind: HostListKind
  in?: string
  id: string
  set: Record<string, string>
  change?: Record<string, string>
  /** What is no longer set after that. */
  unset?: string[]
  /** What is needed first, and goes last. */
  within?: Case[]
}

const own = 'tests-suite'
const inList = (
  kind: HostListKind,
  id: string,
  set: Record<string, string>,
  more: Omit<Case, 'kind' | 'id' | 'set'> = {},
): Case => ({ kind, id, set, ...more })

/** One of everything that can be made without a second computer. */
const cases: Case[] = [
  inList(
    'backup-jobs',
    own,
    { id: own, schedule: 'sat 03:00', storage: 'local', all: '1', mode: 'snapshot' },
    { change: { schedule: 'sun 04:00', comment: 'Weekly' }, unset: ['comment'] },
  ),
  inList(
    'storages',
    own,
    { storage: own, type: 'dir', path: `/var/lib/${own}`, content: 'iso' },
    { change: { content: 'iso,vztmpl', 'prune-backups': 'keep-last=3' }, unset: ['prune-backups'] },
  ),
  inList(
    'pools',
    own,
    { poolid: own, comment: 'Tests' },
    {
      change: { comment: 'Tests of ours' },
      within: [inList('members', 'local', { storage: 'local' }, { in: own })],
    },
  ),
  inList('groups', own, { groupid: own }, { change: { comment: 'Tests' } }),
  inList(
    'users',
    `${own}@pve`,
    { userid: `${own}@pve`, comment: 'Tests', enable: '1' },
    {
      change: { firstname: 'Marco', email: 'marco@example.com', enable: '0' },
      unset: ['email'],
      within: [
        inList('keys', 'one', { tokenid: 'one', privsep: '1' }, { in: `${own}@pve` }),
        inList('rights', `/ ${own}@pve PVEAuditor`, {
          ...{ path: '/', roles: 'PVEAuditor', users: `${own}@pve` },
        }),
      ],
    },
  ),
  inList(
    'roles',
    own,
    { roleid: own, privs: 'VM.Audit' },
    { change: { privs: 'Sys.Audit,VM.Audit' } },
  ),
  inList(
    'realms',
    own,
    { realm: own, type: 'ldap', server1: '172.30.77.9', base_dn: 'dc=example', user_attr: 'uid' },
    { change: { comment: 'Tests' }, unset: ['comment'] },
  ),
  inList(
    'rules',
    '0',
    { type: 'in', action: 'ACCEPT', proto: 'tcp', dport: '8006', comment: own, enable: '0' },
    { change: { dport: '8007' }, unset: ['comment'] },
  ),
  inList(
    'host-rules',
    '0',
    { type: 'in', action: 'DROP', source: '172.30.77.200', enable: '0' },
    { change: { action: 'REJECT' } },
  ),
  inList(
    'rule-groups',
    'suite',
    { group: 'suite', comment: 'Tests' },
    {
      within: [
        inList(
          'group-rules',
          '0',
          { type: 'in', action: 'ACCEPT', macro: 'SSH' },
          { in: 'suite', change: { action: 'DROP' } },
        ),
      ],
    },
  ),
  inList(
    'address-sets',
    'suite',
    { name: 'suite', comment: 'Tests' },
    {
      within: [
        inList(
          'set-addresses',
          '172.30.77.0/24',
          { cidr: '172.30.77.0/24' },
          { in: 'suite', change: { comment: 'Tests' } },
        ),
      ],
    },
  ),
  inList(
    'aliases',
    'suite',
    { name: 'suite', cidr: '172.30.77.9' },
    { change: { comment: 'Tests' } },
  ),
  inList(
    'metrics',
    own,
    { id: own, type: 'influxdb', server: '172.30.77.9', port: '8089', influxdbproto: 'udp' },
    { change: { mtu: '1400' }, unset: ['mtu'] },
  ),
  inList(
    'mail',
    own,
    {
      ...{ name: own, server: 'mail.example.com', 'from-address': 'proxmox@example.com' },
      ...{ mailto: 'marco@example.com', mode: 'starttls' },
    },
    {
      change: { mailto: 'marco@example.com\nanna@example.com', comment: 'Tests' },
      unset: ['comment'],
    },
  ),
  inList(
    'gotify',
    own,
    { name: own, server: 'https://gotify.example.com', token: 'not-a-real-one' },
    { change: { comment: 'Tests' }, unset: ['comment'] },
  ),
  inList(
    'webhooks',
    own,
    { name: own, url: 'https://hooks.example.com', method: 'post' },
    { change: { method: 'put' } },
  ),
  inList(
    'routes',
    own,
    { name: own, target: 'mail-to-root', 'match-severity': 'error', disable: '1' },
    { change: { 'match-severity': 'error\nwarning', mode: 'any' }, unset: ['mode'] },
  ),
  inList(
    'processors',
    `custom-${own}`,
    { cputype: `custom-${own}`, 'reported-model': 'qemu64', flags: '+aes' },
    { change: { hidden: '1' }, unset: ['hidden'] },
  ),
  inList(
    'acme-plugins',
    own,
    { id: own, type: 'dns', api: 'acmedns' },
    { change: { 'validation-delay': '60' }, unset: ['validation-delay'] },
  ),
  inList(
    'folders',
    own,
    { id: own, map: `node=${node},path=/var/lib` },
    { change: { description: 'Tests' }, unset: ['description'] },
  ),
]

/** What can only be changed. It is put back as it was. */
const settings: { kind: HostListKind; name: string; value: string }[] = [
  { kind: 'general', name: 'description', value: 'Tests' },
  { kind: 'node', name: 'description', value: 'Tests' },
  { kind: 'dns', name: 'dns2', value: '9.9.9.10' },
  { kind: 'time', name: 'timezone', value: 'Europe/Berlin' },
  { kind: 'firewall', name: 'policy_in', value: 'REJECT' },
  { kind: 'host-firewall', name: 'log_level_in', value: 'info' },
]

/**
 * The lists of a host, through our own API, against the fake and by hand against a real one. The key
 * may change everything (docs/SECURITY.md section 12, "Manage everything").
 */
export function managesProxmox(open: () => Promise<ProxmoxAt>): void {
  describe('the lists of a host', () => {
    let server: TestServer
    let owner: Browser
    let close: () => Promise<void>
    let isReal = false

    beforeAll(async () => {
      const host = await open()
      close = host.close
      isReal = host.real ?? false
      server = await startTestServer({ real: host.real ?? false })
      owner = (await setUpOwner(server)).browser
      server.tasks.start()
      addConnection(server, {
        ...{ id: 'proxmox', name: 'Proxmox', connector: 'proxmox', address: host.address.href },
        fingerprint: host.fingerprint ?? null,
      })
      saveCredentials(server.core, { connectionId: 'proxmox', userId: null }, host.credentials)
      for (const one of [...cases].reverse()) await clear(one)
    })
    afterAll(async () => {
      await server.close()
      await close()
    })

    const ask = (read: string, query: Record<string, string | undefined>) => {
      const known = Object.entries(query).filter((one): one is [string, string] => Boolean(one[1]))
      const path = `/api/apps/proxmox/reads/${read}?${new URLSearchParams(known).toString()}`
      return owner.get(path)
    }
    const list = async ({ kind, in: parent }: Pick<Case, 'kind' | 'in'>): Promise<HostList> => {
      const { status, body } = await ask('list', { kind, node, in: parent })
      expect(body).not.toHaveProperty('code')
      expect(status).toBe(200)
      return body as HostList
    }
    const entry = async ({ kind, in: parent, id }: Pick<Case, 'kind' | 'in' | 'id'>) => {
      // The only one of its kind has no name.
      const { body } = await ask('entry', id ? { kind, node, in: parent, id } : { kind, node })
      return body as HostEntry & { digest: string | null }
    }
    const act = (
      action: string,
      { kind, in: parent, id }: Pick<Case, 'kind' | 'in' | 'id'>,
      more: object = {},
    ) => {
      const object = [kind, parent, id].filter(Boolean).join('/')
      const typed = [parent, id].filter(Boolean).join('/')
      return owner.confirmed(
        { action: `proxmox.${action}`, object: `proxmox/${object}`, typed: typed || kind },
        ...(['POST', `/api/apps/proxmox/actions/${action}`] as const),
        { kind, node, in: parent, id, ...more },
      )
    }
    /** What an earlier run has left behind. */
    const clear = async (one: Pick<Case, 'kind' | 'in' | 'id' | 'within'>) => {
      const { body } = await ask('list', { kind: one.kind, node })
      if (!(body as Partial<HostList>).entries?.some(({ id }) => id === one.id)) return
      for (const inner of one.within ?? []) {
        if (inner.in !== undefined) await act('entry.delete', inner)
      }
      await act('entry.delete', one)
    }

    const cycle = async (one: Case) => {
      const { id, set, change = {}, unset = [], within = [] } = one
      const { make, lacks, change: fields, remove } = await list(one)
      expect(lacks).toBeNull()
      expect(remove).toBe(true)
      const known = make?.map(({ name }) => name) ?? []
      expect(Object.keys(set).filter((name) => !known.includes(name))).toEqual([])
      const made = await act('entry.make', one, { set })
      expect(made).toMatchObject({ status: 200 })
      expect((await list(one)).entries.map((found) => found.id)).toContain(id)
      if (Object.keys(change).length > 0) {
        expect(fields?.length).toBeGreaterThan(0)
        const { digest, values: before } = await entry(one)
        const changed = await act('entry.change', one, {
          ...{ set: change, unset: [] },
          ...(digest && { digest }),
        })
        expect(changed).toMatchObject({ status: 200, body: {} })
        const { values } = await entry(one)
        for (const [name, value] of Object.entries(change)) {
          // Proxmox gives back what somebody can have several of in any order.
          const sorted = (text = '') => text.split(/, ?/).sort()
          expect({ [name]: sorted(values[name]) }).toEqual({ [name]: sorted(value) })
        }
        // Nothing else went with it.
        for (const [name, value] of Object.entries(before)) {
          if (!['digest', 'next-run'].includes(name) && !(name in change))
            expect({ [name]: values[name] }).toEqual({ [name]: value })
        }
      }
      if (unset.length > 0) {
        expect(await act('entry.change', one, { set: {}, unset })).toMatchObject({ status: 200 })
        const { values } = await entry(one)
        for (const name of unset) expect([undefined, '']).toContain(values[name])
      }
      for (const inner of within) await cycle(inner)
      expect(await act('entry.delete', one)).toMatchObject({ status: 200 })
      expect((await list(one)).entries.map((found) => found.id)).not.toContain(id)
    }

    it.each(cases.map((one) => [one.kind, one] as const))(
      'makes, changes and deletes: %s',
      (_, one) => cycle(one),
      60_000,
    )

    it.each(settings.map((one) => [`${one.kind} ${one.name}`, one] as const))(
      'changes and puts back: %s',
      async (_, { kind, name, value }) => {
        const one = { kind, id: '' }
        const { digest, values } = await entry(one)
        const before = values[name]
        const set = { [name]: value }
        const input = { set, unset: [], ...(digest && { digest }) }
        expect(await act('entry.change', one, input)).toMatchObject({ status: 200 })
        const now = (await entry(one)).values
        expect(now[name]?.trim()).toBe(value)
        const others = Object.keys(values).filter(
          (key) => !['digest', 'time', 'localtime', name].includes(key),
        )
        for (const key of others) expect({ [key]: now[key] }).toEqual({ [key]: values[key] })
        const back = before === undefined ? { set: {}, unset: [name] } : { set: { [name]: before } }
        expect(await act('entry.change', one, { unset: [], ...back })).toMatchObject({
          status: 200,
        })
        expect((await entry(one)).values[name] ?? '').toBe(before ?? '')
      },
      60_000,
    )

    it('shows a new key once, and never again', async () => {
      const user = { kind: 'users', id: `${own}@pve` } as const
      const key = { kind: 'keys', in: user.id, id: 'once' } as const
      await act('entry.make', user, { set: { userid: user.id } })
      const { body } = await act('entry.make', key, { set: { tokenid: 'once' } })
      expect(body).toEqual({ told: expect.stringMatching(/@pve!once=[\da-f-]{36}$/) as string })
      const { told = '' } = body as { told?: string }
      const secret = told.slice(told.indexOf('=') + 1)
      expect(JSON.stringify([await list(key), await entry(key)])).not.toContain(secret)
      await act('entry.delete', user)
    })

    it('writes the network down first, and does it only when told to', async () => {
      const bridge = { kind: 'network', id: 'vmbr77' } as const
      const set = { iface: 'vmbr77', type: 'bridge', autostart: '1' }
      expect(await act('entry.make', bridge, { set })).toMatchObject({ status: 200 })
      expect((await list(bridge)).waiting).toContain('vmbr77')
      const change = { set: { cidr: '10.78.0.1/24' }, unset: [] }
      expect(await act('entry.change', bridge, change)).toMatchObject({ status: 200 })
      expect(
        await act('entry.change', bridge, { set: { comments: 'Tests' }, unset: [] }),
      ).toMatchObject({ status: 200 })
      const { values } = await entry(bridge)
      expect(values).toMatchObject({ cidr: '10.78.0.1/24', autostart: '1', type: 'bridge' })
      const forget = () =>
        owner.confirmed(
          { action: 'proxmox.changes.forget', object: `proxmox/${node}`, typed: node },
          ...([
            'POST',
            '/api/apps/proxmox/actions/changes.forget',
            { kind: 'network', node },
          ] as const),
        )
      expect(await forget()).toMatchObject({ status: 200 })
      const after = await list(bridge)
      expect(after.waiting).toBeNull()
      expect(after.entries.map(({ id }) => id)).not.toContain('vmbr77')

      await act('entry.make', bridge, { set })
      await over(await apply('network', node))
      expect(await list(bridge)).toMatchObject({ waiting: null })
      await act('entry.delete', bridge)
      await over(await apply('network', node))
      expect((await list(bridge)).entries.map(({ id }) => id)).not.toContain('vmbr77')
    }, 120_000)

    it('does the same with virtual networks of the whole cluster', async () => {
      const zone = { kind: 'zones', id: 'suite' } as const
      const net = { kind: 'nets', id: 'suitenet' } as const
      const subnet = { kind: 'subnets', in: 'suitenet', id: 'suite-10.77.0.0-24' } as const
      const made = [
        [zone, { zone: 'suite', type: 'simple' }],
        [net, { vnet: 'suitenet', zone: 'suite' }],
        [subnet, { subnet: '10.77.0.0/24', type: 'subnet', gateway: '10.77.0.1' }],
      ] as const
      for (const [one, set] of made) {
        expect(await act('entry.make', one, { set })).toMatchObject({ status: 200 })
      }
      expect((await list(zone)).waiting).toContain('suite')
      expect((await list(subnet)).entries.map(({ id }) => id)).toEqual([subnet.id])
      await over(await apply('zones'))
      expect((await list(zone)).waiting).toBeNull()
      for (const [one] of [...made].reverse()) {
        expect(await act('entry.delete', one)).toMatchObject({ status: 200 })
      }
      await over(await apply('zones'))
      expect((await list(zone)).entries).toEqual([])
    }, 120_000)

    const works = async (answer: Promise<{ status: number; body: unknown }>) => {
      const { body } = await answer
      expect(body).toHaveProperty('task')
      const { task } = body as { task: string }
      const states: Task['state'][] = ['done', 'failed', 'undone']
      const end = await vi.waitFor(
        async () => {
          const found = (await owner.get(`/api/tasks/${task}`)).body as TaskDetails
          if (!states.includes(found.state)) throw new Error(found.state)
          return found
        },
        { timeout: 50_000, interval: 50 },
      )
      expect(end).toMatchObject({ state: 'done', problem: null })
    }

    describe('the firewall of a machine', () => {
      const at = '/api/apps/proxmox'
      const inAddress = (query: Record<string, string>) => new URLSearchParams(query).toString()
      const deed = async (
        id: string,
        action: 'switch' | 'make' | 'change' | 'delete',
        input: Record<string, unknown>,
      ) => {
        const name = `firewall.${action}`
        const answer = await owner.confirmed(
          { action: `proxmox.${name}`, object: `proxmox/${id}` },
          ...(['POST', `${at}/actions/${name}`, { id, ...input }] as const),
        )
        expect(answer).toMatchObject({ status: 200 })
      }
      const known = async <Reply>(read: string, query: Record<string, string>) => {
        const { status, body } = await owner.get(`${at}/reads/${read}?${inAddress(query)}`)
        expect({ status, body }).toMatchObject({ status: 200 })
        return body as Reply
      }
      const guard = (id: string) => known<MachineGuard>('guard', { id })
      const listed = async (id: string, kind: MachineListKind, set?: string) =>
        (await known<HostList>('firewall', { id, kind, ...(set && { in: set }) })).entries

      const name = `${own}-guarded`
      let id = ''
      const gone = async () => {
        const { machines } = await known<{ machines: Machine[] }>('machines', {})
        for (const old of machines.filter((one) => one.name === name)) {
          await works(
            owner.confirmed(
              { action: 'proxmox.machine.delete', object: `proxmox/${old.id}`, typed: name },
              ...(['POST', `${at}/actions/machine.delete`, { id: old.id }] as const),
            ),
          )
        }
      }
      beforeAll(async () => {
        await gone()
        const wish: NewMachine = {
          ...{ name, node, kind: 'vm', cores: 1, memory: 128, disk: 1, storage: 'local-lvm' },
          ...{ image: null, always: false, start: false },
          network: { bridge: 'vmbr0', vlan: null, address: null, gateway: null, dns: null },
        }
        await works(owner.post(`${at}/actions/machine.make`, wish))
        const { machines } = await known<{ machines: Machine[] }>('machines', {})
        id = machines.find((one) => one.name === name)?.id ?? ''
      }, 120_000)
      afterAll(gone, 60_000)

      it('is on once every card asks it', async () => {
        expect(await guard(id)).toMatchObject({ here: false, cards: [{ guarded: false }] })
        await deed(id, 'switch', { on: true })
        expect(await guard(id)).toEqual({
          ...{ everywhere: false, here: true },
          cards: [{ key: 'net0', guarded: true }],
        })
        const { settings } = await known<MachineDetails>('machine', { id })
        // The card is still the same one.
        expect(settings.find(({ key }) => key === 'net0')?.value).toMatch(
          /^virtio=[\dA-F:]{17},bridge=vmbr0,firewall=1$/,
        )
        await deed(id, 'switch', { on: false })
        expect(await guard(id)).toMatchObject({ here: false })
      }, 120_000)

      it('has rules, sets, names and settings of its own', async () => {
        const [rules, sets, names] = ['machine-rules', 'machine-sets', 'machine-aliases'] as const
        await deed(id, 'make', { kind: names, set: { name: 'home', cidr: '172.30.77.9' } })
        await deed(id, 'make', { kind: sets, set: { name: 'friends', comment: 'Tests' } })
        const inSet = { kind: 'machine-addresses', in: 'friends' } as const
        await deed(id, 'make', { ...inSet, set: { cidr: '172.30.77.0/24' } })
        const rule = { type: 'in', action: 'ACCEPT', enable: '1' }
        await deed(id, 'make', { kind: rules, set: { ...rule, macro: 'SSH' } })
        await deed(id, 'make', { kind: rules, set: { ...rule, source: '+guest/friends' } })
        expect(
          (await listed(id, rules)).map(({ values }) => values.macro ?? values.source),
        ).toEqual(['+guest/friends', 'SSH'])
        await deed(id, 'change', { kind: rules, entry: '1', set: { moveto: '0' }, unset: [] })
        expect((await listed(id, rules))[0]?.values.macro).toBe('SSH')
        const first = { id, kind: rules, entry: '0' }
        const { digest } = await known<{ digest: string }>('firewall-entry', first)
        const change = { kind: rules, entry: '0', set: { comment: 'Tests' }, unset: [], digest }
        await deed(id, 'change', change)
        expect((await listed(id, rules))[0]?.values).toMatchObject({
          macro: 'SSH',
          comment: 'Tests',
        })
        expect((await listed(id, 'machine-addresses', 'friends')).map((one) => one.id)).toEqual([
          '172.30.77.0/24',
        ])
        const policy = { kind: 'machine-firewall', entry: '', unset: [] }
        await deed(id, 'change', { ...policy, set: { policy_in: 'REJECT' } })
        expect((await listed(id, 'machine-firewall'))[0]?.values).toMatchObject({
          policy_in: 'REJECT',
        })
        await deed(id, 'delete', { kind: rules, entry: '1' })
        await deed(id, 'delete', { kind: rules, entry: '0' })
        await deed(id, 'delete', { ...inSet, entry: '172.30.77.0/24' })
        await deed(id, 'delete', { kind: sets, entry: 'friends' })
        await deed(id, 'delete', { kind: names, entry: 'home' })
        for (const kind of [rules, sets, names]) expect(await listed(id, kind)).toEqual([])
        // The log keeps what an earlier machine with this number has met.
        const { lines } = await known<{ lines: string[] }>('firewall-log', { id })
        expect(lines.filter((line) => !line.startsWith(`${id} `))).toEqual([])
      }, 120_000)

      it('is backed up by its job at once, when somebody wants it now', async () => {
        const job = { kind: 'backup-jobs', id: `${own}-now` } as const
        await clear(job)
        const set = { id: job.id, vmid: id, storage: 'local', mode: 'stop', schedule: 'sun 03:00' }
        await act('entry.make', job, { set: { ...set, enabled: '0', comment: 'Tests' } })
        expect((await entry(job)).deed).toBe('backup')
        // Nobody has to say yes to a backup.
        await works(owner.post(`${at}/actions/entry.run`, { ...job, node }))
        const { backups } = await known<{ backups: MachineBackup[] }>('backups', { id })
        expect(backups).toHaveLength(1)
        await works(
          owner.confirmed(
            { action: 'proxmox.backup.delete', object: `proxmox/${id}`, typed: name },
            ...(['POST', `${at}/actions/backup.delete`, { id, backup: backups[0]?.id }] as const),
          ),
        )
        await act('entry.delete', job)
      }, 120_000)
    })

    it('sends a test message at once', async () => {
      const got: string[] = []
      const ear = createServer((request, reply) => {
        got.push(`${request.method ?? ''} ${request.url ?? ''}`)
        reply.end()
      })
      // The host in the test lab reaches this machine there.
      const mine = isReal ? '172.30.77.1' : '127.0.0.1'
      await new Promise<void>((resolve) => ear.listen(0, mine, resolve))
      const { port } = ear.address() as AddressInfo
      const hook = { kind: 'webhooks', id: `${own}-test` } as const
      await clear(hook)
      const url = `http://${mine}:${String(port)}/told`
      await act('entry.make', hook, { set: { name: hook.id, url, method: 'post' } })
      await works(owner.post('/api/apps/proxmox/actions/entry.run', { ...hook, node }))
      expect(got).toEqual(['POST /told'])
      await act('entry.delete', hook)
      ear.close()
    })

    it('asks before it lets people in who are in a directory', async () => {
      const realm = { kind: 'realms', id: `${own}-now` } as const
      await clear(realm)
      const directory = { type: 'ldap', server1: '172.30.77.9', base_dn: 'dc=example' }
      const set = { realm: realm.id, user_attr: 'uid', 'sync-defaults-options': 'scope=both' }
      await act('entry.make', realm, { set: { ...directory, ...set } })
      const { body } = await owner.post('/api/apps/proxmox/actions/entry.run', { ...realm, node })
      expect(body).toEqual({ code: 'forbidden', detail: 'unconfirmed' })
      // There is no directory at this address, and that is what the host says.
      const { task } = (await act('entry.run', realm)).body as { task: string }
      await vi.waitFor(
        async () => {
          expect((await owner.get(`/api/tasks/${task}`)).body).toMatchObject({
            ...{ state: 'failed', problem: { code: 'refused' } },
          })
        },
        { timeout: 50_000, interval: 200 },
      )
      await act('entry.delete', realm)
    }, 60_000)

    it('knows from inside of a machine what runs there and how full it is', async () => {
      // In the test lab this is the machine that Let There Be was installed in.
      const { status, body } = await ask('machine', { id: '100' })
      expect(status).toBe(200)
      const { agent, system, filled, addresses } = body as MachineDetails
      expect({ agent, system }).toEqual({
        ...{ agent: 'answers', system: 'Debian GNU/Linux 13 (trixie)' },
      })
      expect(addresses).toEqual(['172.30.77.50'])
      expect(filled.map(({ place }) => place)).toEqual(['/', '/boot/efi'])
      for (const { used, total } of filled) {
        expect(used).toBeGreaterThan(0)
        expect(used).toBeLessThan(total)
      }
    })

    it('shows the end of the logs of a host', async () => {
      const linesOf = async (of: string) =>
        ((await ask('host-log', { node, of })).body as { lines: string[] }).lines
      const system = await linesOf('system')
      expect(system.length).toBeGreaterThan(20)
      expect(system.every((line) => /^[A-Z][a-z]{2} [ \d]\d /.test(line))).toBe(true)
      expect((await linesOf('firewall')).at(-1)).toMatch(/ \d+\/[A-Z][a-z]{2}\/20\d\d:/)
    })

    const offered = async (of: HostChoiceKind) =>
      ((await ask('choices', { of })).body as { choices: HostChoice[] }).choices

    it('offers what the host has', async () => {
      expect((await offered('targets')).map(({ value }) => value)).toContain('mail-to-root')
      expect((await offered('privileges')).map(({ value }) => value)).toContain('VM.Audit')
      expect(await offered('macros')).toContainEqual({
        ...{ value: 'SSH', name: 'SSH', text: 'Secure shell traffic' },
      })
    })

    it.each(['cards', 'usb'] as const)('gives a device a name: %s', async (kind) => {
      const [device] = await offered(kind)
      expect(device?.value).toContain(`node=${node}`)
      const one = { kind, id: own } as const
      const set = { id: own, map: device?.value ?? '' }
      expect(await act('entry.make', one, { set })).toMatchObject({ status: 200 })
      const { entries } = await list(one)
      const sorted = (value = '') => value.split(',').sort()
      expect(sorted(entries.find(({ id }) => id === own)?.values.map)).toEqual(sorted(set.map))
      expect(await act('entry.delete', one)).toMatchObject({ status: 200 })
    })

    it('puts a rule before or after another', async () => {
      const rule = (id: string) => ({ kind: 'rules', id }) as const
      for (const comment of ['third', 'second', 'first']) {
        const set = { type: 'in', action: 'DROP', enable: '0', comment }
        // A new one goes to the top.
        await act('entry.make', rule('0'), { set })
      }
      const order = async () =>
        (await list(rule('0'))).entries.map(({ values }) => values.comment).slice(0, 3)
      expect(await order()).toEqual(['first', 'second', 'third'])
      const move = (id: string, moveto: string) =>
        act('entry.change', rule(id), { set: { moveto }, unset: [] })
      expect(await move('0', '2')).toMatchObject({ status: 200 })
      expect(await order()).toEqual(['second', 'first', 'third'])
      expect(await move('2', '1')).toMatchObject({ status: 200 })
      expect(await order()).toEqual(['second', 'third', 'first'])
      for (let left = 3; left > 0; left -= 1) await act('entry.delete', rule('0'))
    }, 60_000)

    const spare = '/dev/sdb'
    const disk = async () =>
      (await list({ kind: 'disks' })).entries.find(({ id }) => id === spare)?.values
    it.each([
      ['directories', { name: own, device: spare, filesystem: 'ext4', add_storage: '1' }],
      ['pools-lvm', { name: own, device: spare, add_storage: '1' }],
      ['pools-thin', { name: own, device: spare, add_storage: '0' }],
      ['pools-zfs', { name: own, devices: spare, raidlevel: 'single', add_storage: '1' }],
    ] as const)(
      'makes storage of an empty disk, and empties it again: %s',
      async (kind, set) => {
        expect((await disk())?.used).toBeUndefined()
        const one = { kind, id: own }
        expect(await act('entry.make', one, { set })).toMatchObject({ status: 200 })
        expect((await list(one)).entries.map(({ id }) => id)).toContain(own)
        expect((await disk())?.used).toBeDefined()
        const names = async () => (await list({ kind: 'storages' })).entries.map(({ id }) => id)
        if (set.add_storage === '1') expect(await names()).toContain(own)
        expect(await act('entry.delete', one)).toMatchObject({ status: 200 })
        expect((await list(one)).entries.map(({ id }) => id)).not.toContain(own)
        expect(await names()).not.toContain(own)
        expect((await disk())?.used).toBeUndefined()
      },
      120_000,
    )

    it('tells how a disk is, and gives one a new partition table', async () => {
      const { status, body } = await ask('disk', { node, disk: spare })
      expect(status).toBe(200)
      expect(body).toMatchObject({ health: 'OK' })
      const made = await owner.confirmed(
        { action: 'proxmox.disk.partition', object: `proxmox/${spare}`, typed: spare },
        ...(['POST', '/api/apps/proxmox/actions/disk.partition', { node, disk: spare }] as const),
      )
      await over(made)
    }, 60_000)

    const get = async (read: string) => {
      const { status, body } = await ask(read, { node })
      expect(status).toBe(200)
      return body
    }
    const does = (action: string, object: string, input: object) =>
      owner.confirmed(
        { action: `proxmox.${action}`, object: `proxmox/${object}`, typed: object },
        ...(['POST', `/api/apps/proxmox/actions/${action}`, { node, ...input }] as const),
      )

    it('takes a file from the browser, but never over another one', async () => {
      const name = `${own}-sent.raw`
      const to = { node: 'let-there-be-test', storage: 'local', kind: 'disk', name }
      const send = (more: object = {}, file = randomBytes(3 * 1024 * 1024)) =>
        owner.pass(
          `/api/apps/proxmox/files/image.upload?${new URLSearchParams({ ...to, ...more }).toString()}`,
          file,
        )
      const sent = async () =>
        ((await ask('images', {})).body as { images: HostImage[] }).images.find(
          (one) => one.name === name,
        )
      const away = (id: string) => {
        const input = { node: to.node, image: id }
        return owner.confirmed(
          { action: 'proxmox.image.delete', object: `proxmox/${id}` },
          ...(['POST', '/api/apps/proxmox/actions/image.delete', input] as const),
        )
      }
      const old = await sent()
      if (old) await works(away(old.id))

      await works(send())
      const found = await sent()
      expect(found).toMatchObject({ kind: 'disk', storage: 'local', size: 3 * 1024 * 1024 })
      expect(await send()).toMatchObject({
        ...{ status: 409, body: { code: 'conflict', detail: 'file_exists' } },
      })
      expect(await send({ name: `${own}.txt` })).toMatchObject({
        ...{ status: 400, body: { code: 'invalid', detail: 'name' } },
      })
      // Without a file there is nothing to do.
      expect(await owner.post('/api/apps/proxmox/actions/image.upload', to)).toMatchObject({
        status: 400,
      })
      await works(away(found?.id ?? ''))
      expect(await sent()).toBeUndefined()
    })

    // Nothing is lost with it, so nobody is asked.
    const sourced = (what: 'switch' | 'add' | 'free', input: object = {}) =>
      owner.post(`/api/apps/proxmox/actions/source.${what}`, { node, ...input })

    it('lets a host without a subscription have its updates', async () => {
      const sources = async () => (await get('sources')) as HostSources
      const before = await sources()
      expect(before.sources.map(({ origin }) => origin)).toContain('Debian')
      // However an earlier run has left it: as Proxmox installs it.
      for (const { path, index, paid, enabled, parts } of before.sources) {
        if (paid === enabled) continue
        if (paid || parts.includes('no-subscription')) {
          const { digest } = await sources()
          await sourced('switch', { path, index, enabled: paid, digest })
        }
      }
      expect(await sourced('free')).toMatchObject({ status: 200 })
      const after = await sources()
      expect(after.stuck).toBe(false)
      expect(after.sources.filter(({ paid, enabled }) => paid && enabled)).toEqual([])
      const free = after.sources.find(({ parts }) => parts === 'pve-no-subscription')
      expect(free).toMatchObject({ enabled: true, origin: 'Proxmox', paid: false })
      expect(after.offers.map(({ handle }) => handle)).not.toContain('no-subscription')

      const one = after.sources.find(({ paid }) => paid)
      const put = (enabled: boolean, digest: string) =>
        sourced('switch', {
          ...{ path: one?.path, index: one?.index, enabled, digest },
        })
      expect(await put(true, after.digest)).toMatchObject({ status: 200 })
      const now = await sources()
      expect(now.stuck).toBe(true)
      // Somebody else was faster.
      expect((await put(false, after.digest)).status).toBeGreaterThanOrEqual(400)
      expect(await put(false, now.digest)).toMatchObject({ status: 200 })
    }, 60_000)

    it('takes a certificate of its own, and we go on trusting the host', async () => {
      const certificates = async () => {
        const { body } = await ask('list', { kind: 'certificates', node })
        return (body as HostList).entries.map(({ id }) => id)
      }
      const given = 'pveproxy-ssl.pem'
      // The host starts its pages again. We ask on meanwhile, and it never becomes a stranger.
      const staysKnown = async (has: boolean) => {
        for (let time = 0; time < 14; time++) {
          expect((await certificates()).includes(given)).toBe(has)
          await new Promise((resolve) => setTimeout(resolve, 500))
        }
      }
      if ((await certificates()).includes(given)) await does('certificate.remove', node, {})

      const { cert, key } = await makeCertificate('proxmox.example.com')
      const { key: another } = await makeCertificate('proxmox.example.com')
      const set = (values: object) => does('certificate.set', node, values)
      // A key that does not belong to it.
      expect((await set({ certificates: cert, key: another })).status).toBeGreaterThanOrEqual(400)
      expect(await certificates()).not.toContain(given)

      expect(await set({ certificates: cert, key })).toMatchObject({ status: 200, body: {} })
      await staysKnown(true)
      expect(await does('certificate.remove', node, {})).toMatchObject({ status: 200 })
      await staysKnown(false)
      expect(await does('certificate.remove', node, {})).toMatchObject({ status: 404 })
    }, 90_000)

    it('starts a service again', async () => {
      const input = { node, service: 'chrony', what: 'restart' }
      const answer = await owner.confirmed(
        { action: 'proxmox.service.run', object: 'proxmox/chrony' },
        ...(['POST', '/api/apps/proxmox/actions/service.run', input] as const),
      )
      await over(answer)
      const { entries } = await list({ kind: 'services' })
      expect(entries.find(({ id }) => id === 'chrony')?.values.state).toBe('running')
    }, 60_000)

    it('leaves alone what Let There Be needs for itself', async () => {
      const { entries } = await list({ kind: 'users' })
      const user = 'let-there-be@pve'
      expect(entries.find(({ id }) => id === user)?.ours).toBe(true)
      const one = { kind: 'users', id: user } as const
      const refused = { status: 409, body: { code: 'conflict', detail: 'ours' } }
      expect(await act('entry.delete', one)).toMatchObject(refused)
      expect(await act('entry.change', one, { set: { enable: '0' }, unset: [] })).toMatchObject(
        refused,
      )
    })

    it('says in the words of the host what is wrong with it', async () => {
      const one = { kind: 'aliases', id: 'suite' } as const
      const { status, body } = await act('entry.make', one, {
        set: { name: 'suite', cidr: 'nowhere' },
      })
      expect(status).toBe(502)
      expect(body).toMatchObject({
        code: 'refused',
        detail: expect.stringContaining('cidr') as string,
      })
    })

    // In the test lab `scripts/testlab/shares.sh` has put all of this there.
    it.each([
      ['nfs', '172.30.77.10', ['/srv/tests-files', '/srv/tests-films']],
      ['cifs', '172.30.77.10', ['nobody', 'tests-files', 'tests-films']],
      ['iscsi', '172.30.77.10', ['iqn.2026-12.com.example:tests']],
      ['nvmeof', '172.30.77.10', ['nqn.2026-12.com.example:tests']],
      ['lvm', undefined, ['pve']],
      ['lvmthin', 'pve', ['data']],
      ['zfs', undefined, ['tests-pool']],
    ])('finds what a storage can be made of: %s', async (kind, at, names) => {
      const { status, body } = await ask('find', { node, kind, at })
      expect(status).toBe(200)
      const { choices } = body as { choices: HostChoice[] }
      expect(choices.map(({ value }) => value)).toEqual(expect.arrayContaining(names))
      expect(choices.filter(({ value }) => value.endsWith('$'))).toEqual([])
    })

    it.each(['nfs', 'iscsi', 'nvmeof'])('says that nobody answers: %s', async (kind) => {
      const { body } = await ask('find', { node, kind, at: '172.30.77.9' })
      expect(body).toEqual({ code: 'refused', detail: 'nobody_there' })
    })

    it('asks for no address that the host could take for something else', async () => {
      for (const at of ['--help', 'a b', '']) {
        expect(
          (await owner.post('/api/apps/proxmox/reads/find', { node, kind: 'nfs', at })).status,
        ).toBe(400)
      }
    })

    const apply = (kind: HostListKind, on?: string) =>
      owner.confirmed(
        { action: 'proxmox.changes.apply', object: `proxmox/${on ?? 'cluster'}`, typed: on ?? '' },
        ...(['POST', '/api/apps/proxmox/actions/changes.apply', { kind, node: on }] as const),
      )
    const over = async ({ body }: { body: unknown }) => {
      expect(body).toHaveProperty('task')
      const { task } = body as { task: string }
      const states: Task['state'][] = ['done', 'failed', 'undone']
      const found = await vi.waitFor(
        async () => {
          const one = (await owner.get(`/api/tasks/${task}`)).body as TaskDetails
          if (!states.includes(one.state)) throw new Error(one.state)
          return one
        },
        { timeout: 60_000, interval: 50 },
      )
      expect(found).toMatchObject({ state: 'done', problem: null })
    }
  })
}
