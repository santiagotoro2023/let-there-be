import type { App, WebReplies, WebServer, WebSite } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import type { Tone } from '../../ui'
import { useRead } from '../service'

export const useWeb = (app: App) => useRead<WebServer>(app, 'server', {}, { every: 10 })
/** Every site and every app behind one is asked for this, so not too often. */
export const useReplies = (app: App) => useRead<WebReplies>(app, 'replies', {}, { every: 30 })

export const mayChange = (app: App) => app.actions.includes('config.change')

/** Without the first slash, so that it can go on behind ours in the address of the page. */
export const pathTo = (path: string) => path.replace(/^\//, '')
/**
 * One is known by its file and its first name, because a file can hold several. Turned off, the file has
 * another ending, and it is still the same site.
 */
export const siteId = ({ file, names, line }: Pick<WebSite, 'file' | 'names' | 'line'>) =>
  `${pathTo(file).replace(/\.off$/, '')}:${names[0] ?? String(line)}`
export const siteTitle = ({ names, file }: WebSite) =>
  names[0] ?? file.slice(file.lastIndexOf('/') + 1)

const shortTarget = (target: string) => target.replace(/^http:\/\//, '')
export const leadsTo = ({ targets, redirect, root }: WebSite) =>
  targets.map(shortTarget).join(', ') || redirect || root

/** Whether the app behind a site answers. Nothing while nobody has asked yet. */
export function useSiteState(replies: WebReplies | undefined) {
  const { t } = useTranslation()
  return (site: WebSite): { tone: Tone; word: string } => {
    if (!site.isOn) return { tone: 'idle', word: t('web.off') }
    const behind = replies?.targets.filter(({ target }) => site.targets.includes(target)) ?? []
    if (behind.some(({ works }) => !works)) return { tone: 'bad', word: t('web.silent') }
    if (behind.length > 0) return { tone: 'ok', word: t('web.answers') }
    return { tone: 'idle', word: t('web.on') }
  }
}
