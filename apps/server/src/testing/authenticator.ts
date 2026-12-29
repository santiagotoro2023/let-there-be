import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server'
import { isoCBOR } from '@simplewebauthn/server/helpers'

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest()
const uint32 = (value: number) => {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(value)
  return bytes
}

/** A passkey in software, for tests: real keys and signatures, no fingerprint. */
export class Authenticator {
  readonly id = randomBytes(32)
  readonly #keys = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  #counter = 0
  #user = ''
  readonly #origin: string
  /** Whether the person was asked for a finger, a face or a PIN. */
  readonly #verifies: boolean

  constructor(origin: string, { verifies = true } = {}) {
    this.#origin = origin
    this.#verifies = verifies
  }

  #clientData(type: string, challenge: string) {
    return Buffer.from(
      JSON.stringify({ type, challenge, origin: this.#origin, crossOrigin: false }),
    )
  }

  #authData(attested = Buffer.alloc(0)) {
    const present = 0x01
    const verified = this.#verifies ? 0x04 : 0
    const flags = present | verified | (attested.length > 0 ? 0x40 : 0)
    return Buffer.concat([
      sha256(new URL(this.#origin).hostname),
      Buffer.from([flags]),
      uint32(++this.#counter),
      attested,
    ])
  }

  register(options: { challenge: string; user: { id: string } }): RegistrationResponseJSON {
    this.#user = options.user.id
    const { x, y } = this.#keys.publicKey.export({ format: 'jwk' })
    const key = isoCBOR.encode(
      new Map<number, number | Uint8Array<ArrayBuffer>>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, new Uint8Array(Buffer.from(x ?? '', 'base64url'))],
        [-3, new Uint8Array(Buffer.from(y ?? '', 'base64url'))],
      ]),
    )
    const length = Buffer.alloc(2)
    length.writeUInt16BE(this.id.length)
    const authData = this.#authData(Buffer.concat([Buffer.alloc(16), length, this.id, key]))
    const attestation = isoCBOR.encode(
      new Map<string, string | Map<string, never> | Uint8Array<ArrayBuffer>>([
        ['fmt', 'none'],
        ['attStmt', new Map<string, never>()],
        ['authData', new Uint8Array(authData)],
      ]),
    )
    const id = this.id.toString('base64url')
    return {
      id,
      rawId: id,
      type: 'public-key',
      clientExtensionResults: {},
      response: {
        clientDataJSON: this.#clientData('webauthn.create', options.challenge).toString(
          'base64url',
        ),
        attestationObject: Buffer.from(attestation).toString('base64url'),
        transports: ['internal'],
      },
    }
  }

  answer(options: { challenge: string }): AuthenticationResponseJSON {
    const clientData = this.#clientData('webauthn.get', options.challenge)
    const authData = this.#authData()
    const signature = sign(
      'sha256',
      Buffer.concat([authData, sha256(clientData)]),
      this.#keys.privateKey,
    )
    const id = this.id.toString('base64url')
    return {
      id,
      rawId: id,
      type: 'public-key',
      clientExtensionResults: {},
      response: {
        clientDataJSON: clientData.toString('base64url'),
        authenticatorData: authData.toString('base64url'),
        signature: signature.toString('base64url'),
        userHandle: this.#user,
      },
    }
  }
}
