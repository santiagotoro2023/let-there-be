import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'
import { Agent, request } from 'undici'
import { certificateFor } from '../http/certificate.ts'

const run = promisify(execFile)
const image = 'quay.io/keycloak/keycloak:26.8.4'
const random = () => randomBytes(16).toString('hex')

/** The real Keycloak in Docker, with a certificate nobody vouches for. */
export class Keycloak {
  readonly clientId = 'let-there-be'
  readonly secret = random()
  readonly #password = random()
  readonly #name = `let-there-be-test-${randomBytes(4).toString('hex')}`
  readonly #dir = mkdtempSync(join(tmpdir(), 'let-there-be-keycloak-'))
  /** The browser of somebody who has clicked the warning away. */
  readonly #browser = new Agent({ connect: { rejectUnauthorized: false } })
  issuer = ''

  /** @param people Names with the groups they are in. */
  async start(returnAddress: string, people: Record<string, string[]>): Promise<this> {
    await certificateFor('localhost', this.#dir)
    const realm = {
      realm: 'house',
      enabled: true,
      groups: [...new Set(Object.values(people).flat())].map((name) => ({ name })),
      users: Object.entries(people).map(([name, groups]) => ({
        username: name.toLowerCase(),
        ...{ firstName: name, lastName: 'Muster', email: `${name.toLowerCase()}@example.com` },
        ...{ enabled: true, emailVerified: true, groups },
        credentials: [{ type: 'password', value: this.#password }],
      })),
      clients: [
        {
          ...{ clientId: this.clientId, secret: this.secret, redirectUris: [returnAddress] },
          attributes: { 'pkce.code.challenge.method': 'S256' },
          protocolMappers: [
            {
              name: 'groups',
              protocol: 'openid-connect',
              protocolMapper: 'oidc-group-membership-mapper',
              config: {
                'claim.name': 'groups',
                'full.path': 'false',
                'id.token.claim': 'true',
              },
            },
          ],
        },
      ],
    }
    writeFileSync(join(this.#dir, 'house-realm.json'), JSON.stringify(realm))
    chmodSync(this.#dir, 0o755)
    await run('docker', [
      ...['run', '--detach', '--rm', '--name', this.#name],
      // The key may be read by its owner only.
      ...['--user', `${String(process.getuid?.() ?? 1000)}:0`],
      ...['--volume', `${this.#dir}:/opt/keycloak/data/import:ro`],
      ...[image, 'start-dev', '--import-realm'],
      '--https-certificate-file=/opt/keycloak/data/import/certificate.pem',
      '--https-certificate-key-file=/opt/keycloak/data/import/key.pem',
    ])
    const format = '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'
    const { stdout } = await run('docker', ['inspect', '--format', format, this.#name])
    this.issuer = `https://${stdout.trim()}:8443/realms/house`
    for (let turn = 0; turn < 150; turn++) {
      const answer = await this.#open(this.issuer).catch(() => undefined)
      if (answer?.status === 200) return this
      await sleep(1000)
    }
    throw new Error('Keycloak did not start')
  }

  async #open(url: string, cookie = '', form?: Record<string, string>) {
    const answer = await request(url, {
      dispatcher: this.#browser,
      headers: { cookie, ...(form && { 'content-type': 'application/x-www-form-urlencoded' }) },
      ...(form && { method: 'POST', body: new URLSearchParams(form).toString() }),
    })
    const cookies = [answer.headers['set-cookie'] ?? []].flat()
    return {
      status: answer.statusCode,
      location: String(answer.headers.location ?? ''),
      cookie: cookies.map((one) => one.split(';', 1)[0]).join('; '),
      text: await answer.body.text(),
    }
  }

  /** Types name and password there. Gives back what stands behind the address on the way back. */
  async visit(address: string, name: string): Promise<string> {
    const page = await this.#open(address)
    const action = /<form[^>]*action="([^"]+)"/.exec(page.text)?.[1]?.replaceAll('&amp;', '&')
    if (!action) throw new Error(`No form at Keycloak: ${String(page.status)}`)
    const { status, location } = await this.#open(action, page.cookie, {
      username: name.toLowerCase(),
      password: this.#password,
    })
    if (status !== 302) throw new Error(`Keycloak did not let ${name} in: ${String(status)}`)
    return new URL(location).search
  }

  async stop(): Promise<void> {
    await run('docker', ['stop', '--time', '1', this.#name]).catch(() => undefined)
    await this.#browser.close()
    rmSync(this.#dir, { recursive: true })
  }
}
