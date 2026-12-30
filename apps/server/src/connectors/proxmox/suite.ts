import type {
  HostCard,
  HostImage,
  HostNetwork,
  HostsOverview,
  HostTask,
  Machine,
  MachineBackup,
  MachineDetails,
  MachineHistory,
  MachineSnapshot,
  NewMachine,
  OpenedConsole,
  Task,
  TaskDetails,
} from '@let-there-be/shared'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { saveCredentials } from '../../core/credentials.ts'
import {
  addConnection,
  setUpOwner,
  sitAt,
  startTestServer,
  type Browser,
  type TestServer,
} from '../../testing/server.ts'

export interface ProxmoxAt {
  address: URL
  credentials: { token: string; secret: string }
  fingerprint?: string
  /** A real one is asked at real time, and at an address of the network. */
  real?: boolean
  close: () => Promise<void>
}

const own = 'let-there-be-test-suite'
const lan = { bridge: 'vmbr0', vlan: null, gateway: '172.30.77.1', dns: null }
const image = 'local:import/debian-13-genericcloud-amd64.qcow2'

/**
 * What our side expects of a Proxmox VE, through our own API. Runs against the fake with every check,
 * and against a real one by hand, so that both stay the same. It must hold the image above and a
 * template of Debian 13, and the key may change only what lies in the pool `let-there-be`.
 */
export function speaksWithProxmox(open: () => Promise<ProxmoxAt>): void {
  describe('Proxmox VE', () => {
    let server: TestServer
    let owner: Browser
    let close: () => Promise<void>
    let vm = ''
    let container = ''

    beforeAll(async () => {
      const host = await open()
      close = host.close
      server = await startTestServer({ real: host.real ?? false })
      owner = (await setUpOwner(server)).browser
      server.tasks.start()
      addConnection(server, {
        ...{ id: 'proxmox', name: 'Proxmox', connector: 'proxmox', address: host.address.href },
        fingerprint: host.fingerprint ?? null,
      })
      saveCredentials(server.core, { connectionId: 'proxmox', userId: null }, host.credentials)
      await clean()
    })
    afterAll(async () => {
      await clean()
      await server.close()
      await close()
    })

    const get = async <Reply>(path: string): Promise<Reply> => {
      const { status, body } = await owner.get(`/api/apps/proxmox/reads/${path}`)
      expect(body).not.toHaveProperty('code')
      expect(status).toBe(200)
      return body as Reply
    }
    const post = (action: string, body: object) =>
      owner.post(`/api/apps/proxmox/actions/${action}`, body)
    /** With the question before it, as the page asks it. */
    const confirmed = (
      action: string,
      body: Record<string, unknown> & { id: string },
      typed = '',
    ) =>
      owner.confirmed(
        { action: `proxmox.${action}`, object: `proxmox/${body.id}`, typed },
        ...(['POST', `/api/apps/proxmox/actions/${action}`, body] as const),
      )
    /** Waits until a long one is over. */
    const over = async (answer: { status: number; body: unknown }): Promise<TaskDetails> => {
      expect(answer.body).toHaveProperty('task')
      const { task } = answer.body as { task: string }
      const states: Task['state'][] = ['done', 'failed', 'undone']
      return vi.waitFor(
        async () => {
          const found = (await owner.get(`/api/tasks/${task}`)).body as TaskDetails
          if (!states.includes(found.state)) throw new Error(found.state)
          return found
        },
        { timeout: 170_000, interval: 50 },
      )
    }
    const works = async (answer: Promise<{ status: number; body: unknown }>) => {
      const task = await over(await answer)
      expect(task).toMatchObject({ state: 'done', problem: null })
      return task
    }
    const machines = async () => (await get<{ machines: Machine[] }>('machines')).machines
    const named = async (name: string) => (await machines()).find((one) => one.name === name)
    const machine = (id: string) => get<MachineDetails>(`machine?id=${id}`)
    const setting = (details: MachineDetails, key: string) =>
      details.settings.find((one) => one.key === key)
    const backups = async (id: string) =>
      (await get<{ backups: MachineBackup[] }>(`backups?id=${id}`)).backups
    /** Whatever an earlier run has left behind. */
    const clean = async () => {
      const { machines: all = [] } = (await owner.get('/api/apps/proxmox/reads/machines')).body as {
        machines?: Machine[]
      }
      for (const { id, name, state } of all.filter((one) => one.name.startsWith(own))) {
        for (const { id: backup } of await backups(id)) {
          await over(await confirmed('backup.delete', { id, backup }, name))
        }
        if (state !== 'stopped') await over(await confirmed('machine.stop', { id }))
        await over(await confirmed('machine.delete', { id }, name))
      }
    }
    const wish = async (more: Partial<NewMachine>): Promise<NewMachine> => {
      const { nodes, storages } = await get<HostsOverview>('hosts')
      const node = nodes[0]?.name ?? ''
      const storage = storages.find(({ content }) => content.includes('images'))?.name ?? ''
      return {
        ...{ name: own, node, kind: 'vm', cores: 1, memory: 512, disk: 4, storage, image },
        // Without one it would wait two minutes for a router that is not there.
        ...{ network: { ...lan, address: '172.30.77.22/24' } },
        ...{ always: false, start: true },
        ...more,
      }
    }

    it('says which version it is, and what it stands on', async () => {
      await vi.waitFor(async () => {
        await server.apps.watch.run(server.core, new AbortController().signal)
        await server.apps.settled()
        const { apps } = (await owner.get('/api/apps')).body as { apps: object[] }
        expect(apps[0]).toMatchObject({ state: 'online', version: '9.3.1' })
      })
      const { cluster, nodes, storages } = await get<HostsOverview>('hosts')
      expect(cluster).toBeNull()
      expect(nodes).toMatchObject([{ name: 'let-there-be-test', online: true, cores: 4 }])
      expect(nodes[0]?.memory.total).toBeGreaterThan(8e9)
      expect(storages).toMatchObject([
        { name: 'local', type: 'dir', content: ['backup', 'import', 'iso', 'vztmpl'] },
        { name: 'local-lvm', type: 'lvmthin', content: ['images', 'rootdir'] },
      ])
    })

    it('knows what a new machine can begin with', async () => {
      const { images, networks } = await get<{ images: HostImage[]; networks: HostNetwork[] }>(
        'images',
      )
      expect(images).toContainEqual(expect.objectContaining({ id: image, kind: 'disk' }))
      expect(networks).toMatchObject([{ name: 'vmbr0', address: '172.30.77.10/24' }])
      const { templates } = await get<{ templates: { id: string; name: string }[] }>(
        'templates?node=let-there-be-test',
      )
      expect(templates.map(({ name }) => name)).toContain('debian-13-standard')
      // Those for another processor would begin and end at once.
      expect(templates.filter(({ id }) => id.includes('arm64'))).toEqual([])
    })

    it('makes a virtual machine from an image and starts it', async () => {
      const keys =
        'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOAN6x9w+ALtVrJPMrTjc7xz87/pYSyWp7eKkGDChc2Y me'
      const asked = await wish({ user: 'anna', keys, password: 'hidden-in-the-attic' })
      const task = await works(post('machine.make', asked))
      expect(task).toMatchObject({ kind: 'proxmox.machine.make', thing: own })
      expect(task.steps).toHaveLength(1)
      vm = (await named(own))?.id ?? ''
      expect(await machine(vm)).toMatchObject({
        ...{ name: own, kind: 'vm', state: 'running', pool: 'let-there-be', cores: 1 },
        ...{ memory: { total: 512 * 1024 ** 2 }, disk: { used: null, total: 4 * 1024 ** 3 } },
        ...{ agent: 'silent', protected: false },
      })
      const details = await machine(vm)
      expect(setting(details, 'sshkeys')?.value).toBe(keys)
      expect(setting(details, 'cipassword')?.value).toBe('**********')
      // Neither the task nor the log knows the password.
      const kept = server.core.db.$client.prepare('SELECT input FROM tasks').all()
      expect(JSON.stringify([kept, server.logged()])).not.toContain('hidden-in-the-attic')
    })

    it('shows a change that waits for the next start, and takes it back', async () => {
      const { digest } = await machine(vm)
      const change = { id: vm, set: { cores: '2' }, unset: [], digest }
      expect((await confirmed('machine.change', change)).status).toBe(200)
      const changed = await machine(vm)
      expect(setting(changed, 'cores')).toMatchObject({ value: '1', pending: '2' })
      const old = await confirmed('machine.change', {
        ...change,
        digest: digest.replace(/./g, '0'),
      })
      expect(old.body).toMatchObject({ code: 'conflict' })
      const back = { id: vm, set: {}, unset: [], forget: ['cores'], digest: changed.digest }
      expect((await confirmed('machine.change', back)).status).toBe(200)
      expect(setting(await machine(vm), 'cores')).toMatchObject({ value: '1', pending: null })
    })

    it('says in the words of the host what it does not accept', async () => {
      const { digest } = await machine(vm)
      const change = { id: vm, set: { memory: 'much' }, unset: [], digest }
      const { body } = await confirmed('machine.change', change)
      expect(body).toMatchObject({ code: 'refused' })
      expect((body as { detail: string }).detail).toMatch(/^memory: /)
    })

    it('takes a snapshot, goes back to it and deletes it', async () => {
      await works(post('snapshot.make', { id: vm, name: 'before', text: 'Before the test' }))
      const list = async () =>
        (await get<{ snapshots: MachineSnapshot[] }>(`snapshots?id=${vm}`)).snapshots
      expect(await list()).toMatchObject([
        { name: 'before', text: 'Before the test', memory: false, current: true, parent: null },
      ])
      const back = { id: vm, name: 'before' }
      expect((await confirmed('snapshot.restore', back)).body).toMatchObject({ detail: 'typed' })
      await works(confirmed('snapshot.restore', back, own))
      expect((await machine(vm)).state).toBe('stopped')
      await works(confirmed('snapshot.delete', back))
      expect(await list()).toEqual([])
    })

    it('makes a disk larger', async () => {
      await works(confirmed('disk.grow', { id: vm, disk: 'scsi0', by: 1 }))
      expect(setting(await machine(vm), 'scsi0')?.value).toContain('size=5G')
    })

    it('backs up, protects the backup, restores it as a new one and over the old one', async () => {
      const said = await works(post('backup.make', { id: vm, notes: 'By the test' }))
      expect(said.log.map(({ text }) => text).join('\n')).toContain('Backup job finished')
      const [backup] = await backups(vm)
      expect(backup).toMatchObject({ machine: vm, kind: 'vm', notes: 'By the test' })
      const one = { id: vm, backup: backup?.id ?? '' }
      expect((await post('backup.change', { ...one, protected: true })).status).toBe(200)
      expect((await backups(vm))[0]?.protected).toBe(true)
      const kept = await over(await confirmed('backup.delete', one, own))
      expect(kept.problem).toMatchObject({ code: 'conflict', detail: 'protected' })
      expect((await post('backup.change', { ...one, protected: false })).status).toBe(200)

      const again = `${own}-again`
      await works(confirmed('backup.restore', { ...one, name: again }))
      const restored = await named(again)
      expect(restored).toMatchObject({ state: 'stopped', pool: 'let-there-be' })
      await works(confirmed('machine.delete', { id: restored?.id ?? '' }, again))

      await works(confirmed('backup.replace', one, own))
      expect(await named(own)).toMatchObject({ id: vm, state: 'stopped' })
      await works(confirmed('backup.delete', one, own))
      expect(await backups(vm)).toEqual([])
    })

    it('copies a machine', async () => {
      const name = `${own}-copy`
      await works(confirmed('machine.clone', { id: vm, name, full: true }))
      const copy = await named(name)
      expect(copy).toMatchObject({ kind: 'vm', state: 'stopped' })
      await works(confirmed('machine.delete', { id: copy?.id ?? '' }, name))
      expect(await named(name)).toBeUndefined()
    })

    it('starts, pauses, goes on and stops', async () => {
      await works(post('machine.start', { id: vm }))
      await works(confirmed('machine.pause', { id: vm }))
      expect((await machine(vm)).state).toBe('paused')
      await works(post('machine.resume', { id: vm }))
      expect((await machine(vm)).state).toBe('running')
      await works(confirmed('machine.stop', { id: vm }))
      expect((await named(own))?.state).toBe('stopped')
    })

    it('switches off one that does not react to a restart', async () => {
      await works(post('machine.start', { id: vm }))
      // Nobody in there listens yet.
      const { body } = await confirmed('machine.restart', { id: vm })
      await vi.waitFor(async () => {
        const { tasks } = await get<{ tasks: HostTask[] }>(`tasks?id=${vm}`)
        expect(tasks[0]).toMatchObject({ kind: 'qmreboot', state: 'running' })
      })
      await works(confirmed('machine.stop', { id: vm }))
      expect((await machine(vm)).state).toBe('stopped')
      expect(await over({ status: 200, body })).toMatchObject({ state: 'failed' })
    })

    it('does not delete one that runs, and tells what the host has done', async () => {
      await works(post('machine.start', { id: vm }))
      const { body } = await confirmed('machine.delete', { id: vm }, own)
      expect(body).toMatchObject({ code: 'conflict', detail: 'running' })
      const { tasks } = await get<{ tasks: HostTask[] }>(`tasks?id=${vm}`)
      expect(tasks[0]).toMatchObject({ kind: 'qmstart', thing: vm, state: 'done', problem: null })
      const { lines } = await get<{ lines: string[] }>(
        `log?id=${vm}&task=${encodeURIComponent(tasks[0]?.id ?? '')}`,
      )
      expect(lines.at(-1)).toBe('TASK OK')
      const history = await get<MachineHistory>(`history?id=${vm}&range=hour`)
      expect(history.times.length).toBeGreaterThan(50)
      expect(history.processor).toHaveLength(history.times.length)
    })

    it('stopping one that others need asks for its name', async () => {
      const change = { settings: { own: null, protected: [vm] } }
      expect((await owner.patch('/api/apps/proxmox', change)).status).toBe(200)
      expect((await machine(vm)).protected).toBe(true)
      const { body } = await confirmed('machine.stop', { id: vm })
      expect(body).toMatchObject({ code: 'invalid', detail: 'typed' })
      // Shortly after another stop, Proxmox may still hold on to the machine. That is said, not hidden.
      await vi.waitFor(
        async () => {
          const task = await over(await confirmed('machine.stop', { id: vm }, own))
          if (task.problem?.detail === 'busy') throw new Error('busy')
          expect(task).toMatchObject({ state: 'done', problem: null })
        },
        { timeout: 60_000, interval: 2_000 },
      )
      await owner.patch('/api/apps/proxmox', { settings: { own: null, protected: [] } })
    })

    it('makes a container, which says its address', async () => {
      const { images } = await get<{ images: HostImage[] }>('images')
      const template = images.find(({ name }) => /^debian-13-standard.*amd64/.test(name))
      const network = { ...{ bridge: 'vmbr0', vlan: null }, address: '172.30.77.23/24' }
      const asked = await wish({
        ...{ name: `${own}-box`, kind: 'container', memory: 256, image: template?.id ?? '' },
        ...{ network: { ...network, gateway: '172.30.77.1', dns: '9.9.9.9' } },
        password: 'hidden-in-the-attic',
      })
      await works(post('machine.make', asked))
      container = (await named(`${own}-box`))?.id ?? ''
      await vi.waitFor(
        async () => {
          expect(await machine(container)).toMatchObject({
            ...{ kind: 'container', state: 'running', agent: null },
            addresses: expect.arrayContaining(['172.30.77.23']) as string[],
          })
        },
        { timeout: 20_000, interval: 500 },
      )
      await works(confirmed('machine.shutdown', { id: container }))
      await works(confirmed('machine.delete', { id: container }, `${own}-box`))
    })

    it('opens the screen and the text console of a machine, and lets nobody else in', async () => {
      const open = async (kind: string) => {
        const { status, body } = await owner.post(`/api/apps/proxmox/consoles/${kind}`, { id: vm })
        expect(body).not.toHaveProperty('code')
        expect(status).toBe(200)
        return body as OpenedConsole
      }
      const off = await owner.post('/api/apps/proxmox/consoles/console.screen', { id: vm })
      expect(off.body).toMatchObject({ code: 'conflict', detail: 'stopped' })
      await works(post('machine.start', { id: vm }))

      const screen = await open('console.screen')
      expect(screen).toMatchObject({ kind: 'screen', password: expect.any(String) as string })
      const shown = await sitAt(server, owner, screen.token)
      await vi.waitFor(() => {
        expect(shown.said()).toMatch(/^RFB 003\.008\n/)
      })
      shown.socket.terminate()

      const text = await open('console.text')
      expect(text).toMatchObject({ kind: 'text', password: null })
      const typed = await sitAt(server, owner, text.token)
      typed.socket.send(JSON.stringify({ columns: 100, rows: 30 }))
      await vi.waitFor(() => {
        expect(typed.said()).toContain('starting serial terminal')
      })
      // Once is once.
      const again = await sitAt(server, owner, text.token)
      await vi.waitFor(() => {
        expect(again.closed()).toBe(4404)
      })
      // The machine may still be starting. It answers as soon as somebody is there to answer.
      await vi.waitFor(
        () => {
          typed.socket.send(Buffer.from('\r'))
          expect(typed.said()).toContain('login:')
        },
        { timeout: 120_000, interval: 1000 },
      )
      typed.socket.terminate()
    })

    it('gives a graphics card to a machine that runs, and takes it back', async () => {
      const cards = async () => (await get<{ cards: HostCard[] }>('cards')).cards
      const card = (await cards()).find(({ slot }) => slot === '0000:01:00')
      expect(card).toMatchObject({ ...{ ready: true, beside: [], machines: [] } })
      const mapping = card?.mapping ?? ''
      expect(mapping).not.toBe('')
      const held = async () => (await cards()).find((one) => one.mapping === mapping)?.machines

      await works(confirmed('machine.card', { id: vm, card: mapping }))
      expect(await held()).toEqual([{ id: vm, name: own }])
      const now = await machine(vm)
      // Not only written down: it was started again with it.
      expect(now.state).toBe('running')
      expect(setting(now, 'hostpci0')).toMatchObject({
        ...{ value: `mapping=${mapping},pcie=1`, pending: null },
      })

      // Proxmox would begin, fail in the middle, and refuse every other one from then on.
      const kept = await over(await post('snapshot.make', { id: vm, name: 'awake', memory: true }))
      expect(kept).toMatchObject({ state: 'failed', problem: { detail: 'device' } })
      const asleep = await over(await confirmed('machine.suspend', { id: vm }))
      expect(asleep).toMatchObject({ state: 'failed', problem: { detail: 'device' } })

      const second = await wish({ name: `${own}-card`, image: null, start: false })
      await works(post('machine.make', second))
      const other = (await named(second.name))?.id ?? ''
      const taken = await over(await confirmed('machine.card', { id: other, card: mapping }))
      expect(taken).toMatchObject({ state: 'failed', problem: { detail: 'card_taken' } })

      await works(confirmed('machine.stop', { id: vm }))
      await works(confirmed('machine.card', { id: vm, card: null }))
      expect(await held()).toEqual([])
      expect(setting(await machine(vm), 'hostpci0')).toBeUndefined()
      await works(confirmed('machine.delete', { id: other }, second.name))
    })

    it('says which right is missing', async () => {
      const task = await over(
        await post(
          'machine.make',
          await wish({ start: false, more: { hookscript: 'local:snippets/x.sh' } }),
        ),
      )
      expect(task.state).toBe('failed')
      expect(task.problem?.detail).toContain('hookscript')
    })

    it('takes back a machine that is only half made', async () => {
      const name = `${own}-stopped`
      const { body } = await post('machine.make', await wish({ name }))
      const { task } = body as { task: string }
      const at = `/api/tasks/${task}`
      await vi.waitFor(async () => {
        expect(((await owner.get(at)).body as TaskDetails).log.length).toBeGreaterThan(0)
      }, 20_000)
      const deed = { action: 'task.undo', object: task }
      expect((await owner.confirmed(deed, 'DELETE', at)).status).toBe(200)
      expect((await over({ status: 200, body: { task } })).state).toBe('undone')
      expect(await named(name)).toBeUndefined()
    })
  })
}
