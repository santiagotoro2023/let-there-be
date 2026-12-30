import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { certificateFor } from '../http/certificate.ts'

/** One that nobody has signed, with its key, for a name that belongs to nobody. */
export async function makeCertificate(name: string): Promise<{ cert: string; key: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'let-there-be-certificate-'))
  try {
    const { cert, key } = await certificateFor(name, dir)
    return { cert: cert.toString(), key: key.toString() }
  } finally {
    rmSync(dir, { recursive: true })
  }
}
