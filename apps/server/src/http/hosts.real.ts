import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { App, OpenedConsole, Pairing } from '@let-there-be/shared'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  setUpOwner,
  sitAt,
  startTestServer,
  type Browser,
  type TestServer,
} from '../testing/server.ts'
import { certificateFor } from './certificate.ts'

// The Proxmox of the test lab (scripts/testlab/up.sh). We stand in its network, at the address of this
// machine there.
const root = join(import.meta.dirname, '../../../..')
const lab = 'let-there-be-test'
const [here, port] = ['172.30.77.1', 18443]

let dir: string
let front: Server
let server: TestServer
let owner: Browser

/** What somebody types into the shell of the host, and what it says. */
const shell = (line: string, answer = '') =>
  new Promise<{ code: number | null; said: string }>((done) => {
    // With a terminal, because the script asks there and nowhere else.
    const program = spawn('bash', [join(root, 'scripts/testlab/shell.sh'), '-tt', line])
    let said = ''
    program.stdout.setEncoding('utf8').on('data', (text: string) => {
      said += text
      if (text.includes('[y/N]')) program.stdin.write(`${answer}\n`)
    })
    program.once('exit', (code) => {
      done({ code, said })
    })
  })

beforeAll(async () => {
  expect((await shell('hostname')).said.trim()).toBe(lab)
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-front-'))
  const at = `https://${here}:${String(port)}`
  // Before the server: that one looks at the certificate it is reached with.
  const own = await certificateFor(here, dir)
  server = await startTestServer({ real: true, at })
  await server.app.ready()
  front = createServer(
    own,
    (request, reply) => void server.app.server.emit('request', request, reply),
  )
  await new Promise<void>((resolve) => front.listen(port, here, resolve))
  owner = (await setUpOwner(server)).browser
})
afterAll(async () => {
  await new Promise((done) => front.close(done))
  await server.close()
  rmSync(dir, { recursive: true })
})

const begin = async (scope: 'own' | 'whole') =>
  (await owner.post('/api/hosts/pairings', { scope })).body as Pairing
const found = async ({ id }: Pairing) =>
  (await owner.get(`/api/hosts/pairings/${id}`)).body as Pairing
/** Whether the user of our keys has every right somewhere. */
const mayAll = async () => {
  const { said } = await shell('pveum acl list --output-format json')
  const all = JSON.parse(said) as { roleid: string; ugid: string }[]
  return all
    .filter(({ ugid }) => ugid.startsWith('let-there-be@pve'))
    .some(({ roleid }) => roleid === 'Administrator')
}

describe('one line in the shell of a real Proxmox', () => {
  it('changes nothing when somebody says no', async () => {
    const pairing = await begin('own')
    expect(pairing.line).toContain('--pinnedpubkey')
    const { code, said } = await shell(pairing.line, 'n')
    expect(said).toContain('Nothing was changed.')
    expect(code).toBe(1)
    expect((await found(pairing)).app).toBeNull()
  })

  it('connects the host, and the same one again with other rights', async () => {
    for (const scope of ['own', 'whole', 'own'] as const) {
      const pairing = await begin(scope)
      const { code, said } = await shell(pairing.line, 'y')
      expect(said).toContain('Done.')
      expect(code).toBe(0)
      expect((await found(pairing)).app).toBe('proxmox')
      expect(await mayAll()).toBe(scope === 'whole')
      const { apps } = (await owner.get('/api/apps')).body as { apps: App[] }
      expect(apps).toMatchObject([{ id: 'proxmox', address: 'https://172.30.77.10:8006/' }])
      expect((await owner.get('/api/apps/proxmox/reads/machines')).status).toBe(200)
      // Only the key for everything leads to the command line of the host.
      const { status, body } = await owner.post('/api/apps/proxmox/consoles/console.host', {
        node: 'let-there-be-test',
      })
      expect(status).toBe(scope === 'whole' ? 200 : 403)
      if (scope !== 'whole') continue
      const { socket, said: shown } = await sitAt(server, owner, (body as OpenedConsole).token)
      await vi.waitFor(
        () => {
          expect(shown()).toContain('let-there-be-test login:')
        },
        { timeout: 15_000 },
      )
      socket.terminate()
    }
  })

  it('refuses a line that was used', async () => {
    const pairing = await begin('own')
    await shell(pairing.line, 'y')
    const { code, said } = await shell(pairing.line, 'y')
    expect(said).toContain('This line was used already')
    expect(code).toBe(1)
  })
})
