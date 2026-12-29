import { randomBytes } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { ConfigError } from '../config.ts'
import type { Db } from '../db/open.ts'
import { credentials, identityProviders, totpSecrets } from '../db/schema.ts'
import { defineSetting, getSetting, setSetting } from './settings.ts'
import { places, Vault } from './vault.ts'

const base64 = z.base64()
/** Sealed with the master key: something to recognise it by, and the secret for fingerprints. */
const keySettings = defineSetting({
  key: 'keys',
  schema: z.strictObject({ check: base64, fingerprints: base64 }).nullable(),
  fallback: null,
})

const seal = (vault: Vault, fingerprints: string) => ({
  // Short on purpose: longer values are blacked out in the log from then on.
  check: vault.seal('ok', 'keys', 'check').toString('base64'),
  fingerprints: vault.seal(fingerprints, 'keys', 'fingerprints').toString('base64'),
})

function opens(key: Buffer, check: string): boolean {
  try {
    new Vault(key).open(Buffer.from(check, 'base64'), 'keys', 'check')
    return true
  } catch {
    return false
  }
}

interface Opened {
  vault: Vault
  key: Buffer
  fingerprints: string
}

/**
 * Finds the key that belongs to this database. There are two in the file only if a change of the
 * key was interrupted: then the database says which one counts.
 */
export function openKeys(db: Db, keys: readonly Buffer[]): Opened {
  const saved = getSetting({ db }, keySettings)
  const key = saved ? keys.find((one) => opens(one, saved.check)) : keys[0]
  if (!key) {
    throw new ConfigError(
      'The master key does not belong to this database. Put back the file with the key that was used until now.',
    )
  }
  if (saved) {
    const sealed = Buffer.from(saved.fingerprints, 'base64')
    const fingerprints = new Vault(key).open(sealed, 'keys', 'fingerprints')
    return { key, fingerprints, vault: new Vault(key, fingerprints) }
  }
  const fingerprints = randomBytes(32).toString('base64')
  const vault = new Vault(key, fingerprints)
  setSetting({ db }, keySettings, seal(vault, fingerprints))
  return { key, fingerprints, vault }
}

/** Every column that is sealed. A test compares this with the tables. */
export const sealedColumns = [
  'totp_secrets.secret',
  'identity_providers.client_secret',
  'credentials.sealed',
] as const

/** Seals everything with the new key, or nothing. */
export function changeKey(db: Db, { vault, fingerprints }: Opened, next: Buffer): void {
  const nextVault = new Vault(next, fingerprints)
  const again = (sealed: Buffer, place: string[]) =>
    nextVault.seal(vault.open(sealed, ...place), ...place)
  db.transaction((tx) => {
    for (const { userId, secret } of tx.select().from(totpSecrets).all()) {
      const changed = { secret: again(secret, places.codeApp(userId)) }
      tx.update(totpSecrets).set(changed).where(eq(totpSecrets.userId, userId)).run()
    }
    for (const { id, clientSecret } of tx.select().from(identityProviders).all()) {
      if (!clientSecret) continue
      const changed = { clientSecret: again(clientSecret, places.provider(id)) }
      tx.update(identityProviders).set(changed).where(eq(identityProviders.id, id)).run()
    }
    for (const row of tx.select().from(credentials).all()) {
      const changed = { sealed: again(row.sealed, places.credential(row)) }
      tx.update(credentials).set(changed).where(eq(credentials.id, row.id)).run()
    }
    setSetting({ db }, keySettings, seal(nextVault, fingerprints))
  })
}
