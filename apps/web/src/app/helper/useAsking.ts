import type { HelperQuestion } from '@let-there-be/shared'
import { useRouterState } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useApps } from '../apps'
import { usePages } from '../pages'
import { useViewer } from '../session'

/** Pages it can lead to, in the words of the person who asks. */
export function usePlaces(): NonNullable<HelperQuestion['places']> {
  const { t } = useTranslation()
  const { admin } = useViewer()
  const pages = usePages()
  const { apps } = useApps()
  return [
    ...pages.map(({ title, to }) => ({ title, path: to })),
    ...(admin ? [{ title: t('apps.add'), path: '/add' }] : []),
    ...apps.map(({ id, name }) => ({ title: name, path: `/a/${id}` })),
  ].slice(0, 200)
}

/** Three questions that fit the page (docs/HELPER.md). */
export function useSuggestions(): string[] {
  const { t } = useTranslation()
  const { admin } = useViewer()
  const { appOf } = useApps()
  const path = useRouterState({ select: ({ location }) => location.pathname })
  const app = appOf(/^\/a\/([^/]+)/.exec(path)?.[1] ?? '')
  return [
    app?.state === 'unreachable' && t('helper.ask.silent', { name: app.name }),
    app?.connector === 'ollama' && path.includes('/models') && t('helper.ask.models'),
    path === '/activity' && t('helper.ask.failed'),
    path.startsWith('/settings') && t('helper.ask.page'),
    t('helper.ask.attention'),
    admin && t('helper.ask.add'),
    path !== '/activity' && t('helper.ask.failed'),
  ]
    .filter((question) => question !== false)
    .slice(0, 3)
}
