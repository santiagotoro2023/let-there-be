import { startProxmox } from '../../../../../fakes/proxmox/index.ts'
import { speaksWithProxmox } from './suite.ts'

speaksWithProxmox(() => startProxmox())
