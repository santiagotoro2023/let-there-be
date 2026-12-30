import { startProxmox } from '../../../../../fakes/proxmox/index.ts'
import { managesProxmox } from './lists.suite.ts'
import { speaksWithProxmox } from './suite.ts'

speaksWithProxmox(() => startProxmox())
managesProxmox(async () => {
  const proxmox = await startProxmox()
  proxmox.mayAll = true
  return proxmox
})
