import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto'

import { hide } from '../log.ts'

const nonceLength = 12
const tagLength = 16

/** What a sealed value belongs to. Here, so that reading, writing and a new key agree. */
export const places = {
  /** What waits in a task until it is needed. */
  task: (app: string, action: string, field: string) => ['task', app, action, field] as const,
  codeApp: (userId: string) => ['totp', userId],
  provider: (id: string) => ['identity-provider', id, 'client-secret'],
  credential: (row: { connectionId: string; field: string; userId: string | null }) => [
    'credential',
    row.connectionId,
    row.field,
    ...(row.userId === null ? [] : [row.userId]),
  ],
}

/**
 * Encrypts credentials (docs/SECURITY.md section 6). `belongsTo` says what the value is for. A
 * ciphertext that was moved to another place in the database can then no longer be opened.
 */
export class Vault {
  readonly #encryption: Buffer
  readonly #fingerprints: Buffer

  /**
   * @param fingerprintSecret What fingerprints are made with. Outlives a change of the master key,
   * because a fingerprint cannot be made anew: nobody has the value any more.
   */
  constructor(masterKey: Buffer, fingerprintSecret?: string) {
    hide(masterKey.toString('base64'))
    const derive = (purpose: string) =>
      Buffer.from(hkdfSync('sha256', masterKey, '', `let-there-be ${purpose}`, 32))
    // One key per purpose, so that none can be used to attack the other.
    this.#encryption = derive('encryption')
    this.#fingerprints = fingerprintSecret
      ? Buffer.from(fingerprintSecret, 'base64')
      : derive('fingerprints')
  }

  seal(value: string, ...belongsTo: string[]): Buffer {
    hide(value)
    const nonce = randomBytes(nonceLength)
    const cipher = createCipheriv('aes-256-gcm', this.#encryption, nonce)
    cipher.setAAD(Buffer.from(JSON.stringify(belongsTo)))
    const sealed = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
    return Buffer.concat([nonce, cipher.getAuthTag(), sealed])
  }

  open(sealed: Buffer, ...belongsTo: string[]): string {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.#encryption,
      sealed.subarray(0, nonceLength),
      { authTagLength: tagLength },
    )
    decipher.setAAD(Buffer.from(JSON.stringify(belongsTo)))
    decipher.setAuthTag(sealed.subarray(nonceLength, nonceLength + tagLength))
    const text = decipher.update(sealed.subarray(nonceLength + tagLength))
    const value = Buffer.concat([text, decipher.final()]).toString('utf8')
    hide(value)
    return value
  }

  /**
   * To recognise a short secret again without keeping it. Needs the master key, so that a stolen
   * database is not enough to try all possible codes.
   */
  fingerprint(value: string, ...belongsTo: string[]): string {
    return createHmac('sha256', this.#fingerprints)
      .update(JSON.stringify([...belongsTo, value]))
      .digest('base64url')
  }
}
