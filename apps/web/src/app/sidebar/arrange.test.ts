import { describe, expect, it } from 'vitest'
import { allGroups, groupOf, named, reorder, sidebarOf, type Arrangement } from './arrange'

const apps = [
  { id: 'jellyfin', name: 'Jellyfin', category: 'media' },
  { id: 'romm', name: 'RomM', category: 'media' },
  { id: 'paperless', name: 'Paperless-ngx', category: 'documents' },
] as const
const plain: Arrangement = {
  ...{ railOrder: [], railHidden: [], railPins: [], railGroups: [], ownApps: {} },
}
const ids = (now: Partial<Arrangement>) => sidebarOf(apps, { ...plain, ...now }).map(({ id }) => id)

describe('the sidebar', () => {
  it('has one place per group that holds an app', () => {
    expect(ids({})).toEqual(['documents', 'media'])
  })

  it('follows the order somebody has chosen, new groups come last', () => {
    expect(ids({ railOrder: ['media'] })).toEqual(['media', 'documents'])
  })

  it('leaves out what is hidden', () => {
    expect(ids({ railHidden: ['media'] })).toEqual(['documents'])
  })

  it('takes pins among the groups, each once', () => {
    const now = { railPins: ['romm', 'romm'], railOrder: ['app:romm'] }
    expect(ids(now)).toEqual(['app:romm', 'documents', 'media'])
  })

  it('takes pinned pages, but only those the person has', () => {
    const now = { ...plain, railPins: ['page:users', 'page:gone'], railOrder: ['page:users'] }
    expect(sidebarOf(apps, now, ['page:users']).map(({ id }) => id)).toEqual([
      ...['page:users', 'documents', 'media'],
    ])
    expect(sidebarOf(apps, now).map(({ id }) => id)).toEqual(['documents', 'media'])
  })

  it('gives a pinned app one place, not two', () => {
    expect(ids({ railPins: ['paperless'] })).toEqual(['media', 'app:paperless'])
    const media = sidebarOf(apps, { ...plain, railPins: ['romm'] }).find(({ id }) => id === 'media')
    expect(media).toMatchObject({ apps: [{ id: 'jellyfin' }] })
  })

  it('shows nothing of an app the person may not see', () => {
    const now = {
      railPins: ['proxmox'],
      railOrder: ['app:proxmox', 'machines'],
      ownApps: { proxmox: { name: 'The server', group: 'media' } },
    }
    expect(ids(now)).toEqual(['documents', 'media'])
    expect(JSON.stringify(sidebarOf(apps, { ...plain, ...now }))).not.toMatch(/proxmox|The server/)
  })

  it('moves apps into a group of their own, and back when it is gone', () => {
    const ownApps = { romm: { group: 'own-games' } }
    const railGroups = [{ id: 'own-games', name: 'Games', icon: 'play' }]
    const games = allGroups(apps, { ...plain, ownApps, railGroups }).find(
      ({ id }) => id === 'own-games',
    )
    expect(games).toMatchObject({ name: 'Games', icon: 'play', key: undefined })
    expect(games?.apps.map(({ id }) => id)).toEqual(['romm'])
    expect(groupOf(apps[1], { ownApps, railGroups: [] })).toBe('media')
  })

  it('takes a name of their own', () => {
    const ownApps = { jellyfin: { name: 'Films' } }
    expect(named(apps, { ownApps }).map(({ name }) => name)).toEqual([
      ...['Films', 'RomM', 'Paperless-ngx'],
    ])
  })
})

describe('reorder', () => {
  it('keeps the place of what does not show', () => {
    expect(reorder(['a', 'hidden', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'a', 'hidden', 'b'])
    expect(reorder(['hidden', 'a', 'b'], ['b', 'a'])).toEqual(['hidden', 'b', 'a'])
  })
})
