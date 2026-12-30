import { spawn } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface Shell {
  /** Runs a fixed command over there. Throws with the last thing it said. */
  run: (
    command: string,
    options?: { input?: string | Buffer; say?: (line: string) => void },
  ) => Promise<string>
  close: () => Promise<void>
}
export type OpenShell = (way: {
  address: string
  user: string
  key: string
  signal: AbortSignal
}) => Promise<Shell>

/** For one machine only, and thrown away with it. */
export function makeKey(name: string): { secret: string; open: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)
  const part = (value: Buffer) => {
    const size = Buffer.alloc(4)
    size.writeUInt32BE(value.length)
    return Buffer.concat([size, value])
  }
  const blob = Buffer.concat([part(Buffer.from('ssh-ed25519')), part(raw)])
  return {
    secret: privateKey.export({ format: 'pem', type: 'pkcs8' }),
    open: `ssh-ed25519 ${blob.toString('base64')} ${name}`,
  }
}

/**
 * Goes into a machine that we have made minutes ago (docs/PROVISIONING.md section 5). Nobody knows its
 * key yet, so the first one is believed, and no other one while this shell is open.
 */
export const openShell: OpenShell = async ({ address, user, key, signal }) => {
  const folder = await mkdtemp(join(tmpdir(), 'let-there-be-shell-'))
  const file = join(folder, 'key')
  await writeFile(file, key, { mode: 0o600 })
  const options = {
    ...{ BatchMode: 'yes', ConnectTimeout: '8', ServerAliveInterval: '15' },
    ...{ StrictHostKeyChecking: 'accept-new', UserKnownHostsFile: join(folder, 'known') },
    ...{ IdentitiesOnly: 'yes', LogLevel: 'ERROR' },
  }
  const fixed = Object.entries(options).flatMap(([name, value]) => ['-o', `${name}=${value}`])
  return {
    run: (command, { input = '', say } = {}) =>
      new Promise((resolve, reject) => {
        // Not our own settings and keys: only this machine and this key.
        const args = ['-F', 'none', '-i', file, ...fixed, `${user}@${address}`, command]
        const child = spawn('ssh', args, { signal, stdio: 'pipe' })
        let out = ''
        let said = ''
        let line = ''
        child.stdout.on('data', (part: Buffer) => {
          out += part.toString()
          line += part.toString()
          const lines = line.split('\n')
          line = lines.pop() ?? ''
          for (const one of lines) if (one.trim()) say?.(one)
        })
        child.stderr.on('data', (part: Buffer) => (said = `${said}${part.toString()}`.slice(-2000)))
        // It says why when it ends. Without this, a machine that hangs up would end us.
        child.stdin.on('error', () => undefined)
        child.on('error', reject)
        child.on('close', (code) => {
          if (code === 0) resolve(out)
          else reject(new Error(said.trim() || `ended with ${String(code)}`))
        })
        child.stdin.end(input)
      }),
    close: () => rm(folder, { recursive: true, force: true }),
  }
}
