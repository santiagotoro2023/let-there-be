import { execFile } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs'
import { isIP } from 'node:net'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
/** Marks certificates we made, so that one from somebody else is never replaced. */
const maker = 'Let There Be self-signed'
const day = 24 * 60 * 60 * 1000

export interface Certificate {
  cert: Buffer
  key: Buffer
}

/**
 * The certificate of port 8443. Whoever wants their own puts it into the folder. Otherwise the
 * server makes one, and a new one a month before it ends.
 */
export async function certificateFor(
  hostname: string,
  dir: string,
  now = new Date(),
): Promise<Certificate> {
  const cert = join(dir, 'certificate.pem')
  const key = join(dir, 'key.pem')
  if (existsSync(cert) && existsSync(key)) {
    const known = new X509Certificate(readFileSync(cert))
    const ours = known.subject.includes(maker)
    const fits = isIP(hostname) ? known.checkIP(hostname) : known.checkHost(hostname)
    const lasts = known.validToDate.getTime() - now.getTime() > 30 * day
    if (!ours || (fits && lasts)) return { cert: readFileSync(cert), key: readFileSync(key) }
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const name = `${isIP(hostname) ? 'IP' : 'DNS'}:${hostname}`
  // openssl writes the key so that only its owner can read it.
  await run('openssl', [
    ...['req', '-x509', '-noenc', '-sha256', '-days', '825'],
    ...['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256'],
    ...['-subj', `/CN=${maker}`],
    ...['-addext', `subjectAltName=${name},DNS:localhost`],
    ...['-addext', 'extendedKeyUsage=serverAuth'],
    ...['-keyout', `${key}.new`, '-out', `${cert}.new`],
  ])
  // First both, then the names: a crash in between leaves no half pair.
  renameSync(`${key}.new`, key)
  renameSync(`${cert}.new`, cert)
  return { cert: readFileSync(cert), key: readFileSync(key) }
}
