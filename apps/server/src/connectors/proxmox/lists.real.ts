import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { lookAtCertificate } from '../../core/http.ts'
import { managesProxmox } from './lists.suite.ts'

// The one in the test lab, with a key that may do everything (docs/TESTLAB.md).
const root = join(import.meta.dirname, '../../../../..')
const address = new URL(process.env.PROXMOX_URL ?? 'https://172.30.77.10:8006/')

managesProxmox(async () => {
  const [token = '', secret = ''] = readFileSync(join(root, '.testlab/whole.token'), 'utf8')
    .trim()
    .split('=')
  const { fingerprint } = await lookAtCertificate(address)
  return {
    ...{ address, fingerprint, credentials: { token, secret }, real: true },
    close: () => Promise.resolve(),
  }
})
