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
  /** What it is fetching, and the job that does it. */
  model?: string | undefined
  fetching?: string | undefined
}

function createGuide(name: string) {
  const key = `let-there-be.${name}-guide`
  const stored = sessionStorage.getItem(key)
  const guide = createStore<Guide>(stored ? (JSON.parse(stored) as Guide) : {})
  return {
    use: guide.use,
    change: (change: Partial<Guide>) => {
      guide.set((now) => ({ ...now, ...change }))
      sessionStorage.setItem(key, JSON.stringify(guide.get()))
    },
    clear: () => {
      guide.set({})
      sessionStorage.removeItem(key)
    },
  }
}

export const vpnGuide = createGuide('vpn')
export const ollamaGuide = createGuide('ollama')
export const nginxGuide = createGuide('nginx')
