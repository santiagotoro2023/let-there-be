import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { lookAtCertificate } from '../../core/http.ts'
import { speaksWithProxmox } from './suite.ts'

// The one in the test lab (scripts/testlab/up.sh, docs/TESTLAB.md). Its key is of the kind that
// deploy/add-proxmox-host.sh makes with "own".
const root = join(import.meta.dirname, '../../../../..')
const address = new URL(process.env.PROXMOX_URL ?? 'https://172.30.77.10:8006/')

speaksWithProxmox(async () => {
  const [token = '', secret = ''] = readFileSync(join(root, '.testlab/explore.token'), 'utf8')
    .trim()
    .split('=')
  const { fingerprint } = await lookAtCertificate(address)
  return {
    ...{ address, fingerprint, credentials: { token, secret }, real: true },
    close: () => Promise.resolve(),
  }
})
