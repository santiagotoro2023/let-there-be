import type { Connector } from './contract.ts'
import { nginx } from './nginx/index.ts'
import { ollama } from './ollama/index.ts'
import { proxmox } from './proxmox/index.ts'
import { tile } from './tile/index.ts'
import { wireguard } from './wireguard/index.ts'

/** One line per connector. The core gets them handed in and never names one. */
export const connectors: readonly Connector[] = [tile, nginx, ollama, proxmox, wireguard]
