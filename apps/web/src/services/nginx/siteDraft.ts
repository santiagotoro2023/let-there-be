import type { SiteForm } from '@let-there-be/shared'
import { isPlace, partsOf } from '../wireguard/addresses'

/** The form of a site, as somebody types it. */
export interface SiteDraft {
  names: string
  target: string
  websocket: boolean
  upload: number | null
  access: 'everyone' | 'chosen'
  allowed: string
  chain: string
  key: string
  forced: boolean
  more: string
  /** Somebody has said which certificate it is, so none is proposed any more. */
  picked: boolean
}

const targetOf = ({ scheme, host, port }: SiteForm['target']) =>
  `${scheme}://${host.includes(':') ? `[${host}]` : host}:${String(port)}`

export const draftOf = (form: SiteForm): SiteDraft => ({
  ...{ names: form.names.join(', '), target: targetOf(form.target), websocket: form.websocket },
  ...{ upload: form.upload, access: form.allowed.length > 0 ? 'chosen' : 'everyone' },
  allowed: form.allowed.join('\n'),
  ...{ chain: form.certificate?.chain ?? '', key: form.certificate?.key ?? '' },
  ...{ forced: form.forced, more: form.more, picked: true },
})

/** @param networks Where the machine with NGINX stands: proposed for sites that not everybody may see. */
export const newDraft = (networks: readonly string[]): SiteDraft => ({
  ...{ names: '', target: '', websocket: true, upload: 100, access: 'everyone' },
  ...{ allowed: networks.join('\n'), chain: '', key: '', forced: true, more: '' },
  picked: false,
})

/** "192.168.1.20:8000" or a whole address, as it stands in the browser. */
export function readTarget(text: string): SiteForm['target'] | undefined {
  const whole = /^https?:\/\//i.test(text.trim()) ? text.trim() : `http://${text.trim()}`
  if (!URL.canParse(whole)) return undefined
  const { protocol, hostname, port, pathname, search, username } = new URL(whole)
  if (!hostname || pathname !== '/' || search || username) return undefined
  const scheme = protocol === 'https:' ? 'https' : 'http'
  return {
    ...{ scheme, host: hostname.replace(/^\[|\]$/g, '') },
    port: port ? Number(port) : scheme === 'https' ? 443 : 80,
  }
}

const label = '[a-z\\d]([a-z\\d-]{0,61}[a-z\\d])?'
const name = new RegExp(`^(\\*\\.)?(${label}\\.)*${label}$`)
export const isSiteName = (text: string) => name.test(text)
const isPath = (text: string) => /^\/[\w ./@+-]+$/.test(text)

/** What cannot be right, by the field it stands in. */
export const mistakesIn = (draft: SiteDraft) => ({
  names: partsOf(draft.names.toLowerCase()).find((one) => !isSiteName(one)),
  target: draft.target.trim() !== '' && !readTarget(draft.target) ? draft.target : undefined,
  allowed:
    draft.access === 'chosen' ? partsOf(draft.allowed).find((one) => !isPlace(one)) : undefined,
  chain: draft.chain && !isPath(draft.chain) ? draft.chain : undefined,
  // One without the other is of no use to NGINX.
  key: (draft.key && !isPath(draft.key)) || !draft.key !== !draft.chain ? draft.key : undefined,
})

/** What it says, or nothing while something is missing or wrong. */
export function formOf(draft: SiteDraft): SiteForm | undefined {
  const target = readTarget(draft.target)
  const names = partsOf(draft.names.toLowerCase())
  const allowed = draft.access === 'chosen' ? partsOf(draft.allowed) : []
  const isWrong = Object.values(mistakesIn(draft)).some((one) => one !== undefined)
  if (!target || names.length === 0 || draft.upload === null || isWrong) return undefined
  // Nobody at all could come in then.
  if (draft.access === 'chosen' && allowed.length === 0) return undefined
  const { websocket, upload, chain, key, forced, more } = draft
  return {
    ...{ names, target, websocket, upload, allowed, forced, more: more.trim() },
    certificate: chain ? { chain, key } : null,
  }
}
