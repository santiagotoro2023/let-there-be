import type { Connector } from './contract.ts'
import { tile } from './tile/index.ts'

/** One line per connector. The core gets them handed in and never names one. */
export const connectors: readonly Connector[] = [tile]
