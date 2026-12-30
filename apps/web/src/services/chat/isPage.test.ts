import { expect, it } from 'vitest'
import { isPage } from './isPage'

it('links in an answer lead to pages of ours and nowhere else', () => {
  const pages = ['/', '/alerts', '/a/films', '/a/films/settings', '/settings/backup', '/apps?x=1']
  expect(pages.filter((path) => !isPage(path))).toEqual([])
  const others = [
    ...['//other.host', '/\\other.host', '/a/\\other.host', '/api/session', '/list_apps', '/dev/x'],
    ...['https://other.host', 'javascript:alert(1)', 'alerts', '', '/alerts.evil'],
  ]
  expect(others.filter(isPage)).toEqual([])
})
