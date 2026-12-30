import { createStore } from '../../app/store'

/** How far somebody has come. It survives a reload, and so does the machine that is being made. */
interface Guide {
  /** `new`: on this Proxmox. `line`: a machine that is there already. */
  way?: 'new' | 'line' | undefined
  pairing?: string | undefined
  /** The job that makes the machine, and where that will be. */
  task?: string | undefined
  address?: string | undefined
  /** What it has become here. */
  app?: string | undefined
}

const key = 'let-there-be.vpn-guide'
const stored = sessionStorage.getItem(key)
const guide = createStore<Guide>(stored ? (JSON.parse(stored) as Guide) : {})
export const useVpnGuide = guide.use

export function changeVpnGuide(change: Partial<Guide>): void {
  guide.set((now) => ({ ...now, ...change }))
  sessionStorage.setItem(key, JSON.stringify(guide.get()))
}
export function clearVpnGuide(): void {
  guide.set({})
  sessionStorage.removeItem(key)
}
