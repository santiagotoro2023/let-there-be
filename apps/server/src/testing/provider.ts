import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

async function formOf(request: IncomingMessage): Promise<URLSearchParams> {
  const parts: Buffer[] = []
  for await (const part of request) parts.push(part as Buffer)
  return new URLSearchParams(Buffer.concat(parts).toString())
}

/** A sign-in provider for tests: real signatures and a real check of PKCE, but nobody types. */
export class FakeProvider {
  readonly clientId = 'let-there-be'
  readonly secret = 'secret-of-the-client'
  issuer = ''
  /** Who sits there and signs in. */
  person: Record<string, unknown> = { sub: 'person-1', name: 'Berta' }
  /** Said only when asked separately, not in the ID token. */
  onlyOnRequest: string[] = []
  /** Changes the ID token before or after it is signed. */
  tamper: { claims?: Record<string, unknown>; signature?: boolean } = {}
  readonly #keys = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  readonly #codes = new Map<string, URLSearchParams>()
  readonly #now: () => Date
  readonly #server = createServer((request, reply) => {
    const url = new URL(request.url ?? '', this.issuer)
    if (url.pathname === '/authorise') {
      // Whoever comes with a real browser is sent straight back.
      const back = `${url.searchParams.get('redirect_uri') ?? ''}${this.visit(url.href)}`
      reply.writeHead(302, { location: back }).end()
      return
    }
    void this.#answer(request).then(([status, body]) => {
      reply.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    })
  })

  constructor(now: () => Date) {
    this.#now = now
  }

  async start(): Promise<this> {
    await new Promise<void>((resolve) => this.#server.listen(0, 'localhost', resolve))
    this.issuer = `http://localhost:${String((this.#server.address() as AddressInfo).port)}`
    return this
  }

  stop = () => {
    this.#server.closeAllConnections()
    this.#server.close()
  }

  /** What the browser does there. Gives back what stands behind the address when it returns. */
  visit(address: string): string {
    const { searchParams: asked } = new URL(address)
    const code = randomBytes(16).toString('hex')
    this.#codes.set(code, asked)
    return `?${new URLSearchParams({ code, state: asked.get('state') ?? '' }).toString()}`
  }

  async #answer(request: IncomingMessage): Promise<[number, object]> {
    const { issuer } = this
    switch (request.url) {
      case '/.well-known/openid-configuration':
        return [
          200,
          {
            issuer,
            authorization_endpoint: `${issuer}/authorise`,
            token_endpoint: `${issuer}/token`,
            userinfo_endpoint: `${issuer}/person`,
            jwks_uri: `${issuer}/keys`,
            response_types_supported: ['code'],
            subject_types_supported: ['public'],
            id_token_signing_alg_values_supported: ['ES256'],
          },
        ]
      case '/keys': {
        const key = this.#keys.publicKey.export({ format: 'jwk' })
        return [200, { keys: [{ ...key, kid: 'one', alg: 'ES256', use: 'sig' }] }]
      }
      case '/person':
        return [200, this.person]
      case '/token':
        return this.#token(await formOf(request))
      default:
        return [404, {}]
    }
  }

  #token(form: URLSearchParams): [number, object] {
    if (form.get('client_secret') !== this.secret) return [401, { error: 'invalid_client' }]
    const code = form.get('code') ?? ''
    const asked = this.#codes.get(code)
    this.#codes.delete(code)
    const challenge = createHash('sha256')
      .update(form.get('code_verifier') ?? '')
      .digest('base64url')
    if (asked?.get('code_challenge') !== challenge) return [400, { error: 'invalid_grant' }]
    const now = Math.floor(this.#now().getTime() / 1000)
    const claims = {
      ...Object.fromEntries(
        Object.entries(this.person).filter(([name]) => !this.onlyOnRequest.includes(name)),
      ),
      iss: this.issuer,
      aud: this.clientId,
      iat: now,
      exp: now + 300,
      auth_time: now,
      nonce: asked.get('nonce'),
      ...this.tamper.claims,
    }
    const signed = `${encode({ alg: 'ES256', kid: 'one' })}.${encode(claims)}`
    const signature = sign('sha256', Buffer.from(this.tamper.signature ? 'other' : signed), {
      key: this.#keys.privateKey,
      dsaEncoding: 'ieee-p1363',
    })
    return [
      200,
      {
        access_token: 'access',
        token_type: 'bearer',
        id_token: `${signed}.${signature.toString('base64url')}`,
      },
    ]
  }
}
