import { startProxmox } from '../../../../../fakes/proxmox/index.ts'
import { managesProxmox } from './lists.suite.ts'
import { speaksWithProxmox } from './suite.ts'

speaksWithProxmox(() => startProxmox())
managesProxmox(async () => {
  const proxmox = await startProxmox()
  proxmox.mayAll = true
  const config = { cores: 2, memory: '2048', name: 'let-there-be', agent: '1' }
  proxmox.add({ id: '100', name: 'let-there-be', talks: true, config })
  return proxmox
})
