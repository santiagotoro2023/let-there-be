import type { SessionState } from '@let-there-be/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listen } from '../core/events.ts'
import { preferences } from '../db/schema.ts'
import {
  addPerson,
  setUpOwner,
  signIn,
  startTestServer,
  type Browser,
  type TestServer,
} from '../testing/server.ts'

let server: TestServer
let marco: Browser
let anna: Browser
beforeEach(async () => {
  server = await startTestServer()
  ;({ browser: marco } = await setUpOwner(server))
  await addPerson(server, 'Anna')
  anna = server.browser()
  await signIn(anna, 'Anna')
})
afterEach(async () => {
  await server.close()
})

const own = '/api/me/preferences'
const note = { id: 'note:1', size: { w: 2, h: 1 } }
const meOf = async (who: Browser) => {
  const state = (await who.get('/api/session')).body as SessionState
  if (state.state !== 'signed_in') throw new Error('Nobody is signed in.')
  return state.me
}
const seenBy = async (who: Browser) => (await meOf(who)).preferences

describe('what people arrange for themselves', () => {
  it('stays, for them alone, and only what differs from the default is kept', async () => {
    expect(await seenBy(anna)).toEqual({ own: {}, everyone: {}, locked: [], undoable: false })
    await anna.patch(own, { accent: 'cyan', railOrder: ['media', 'machines'] })
    await anna.patch(own, { accent: null, wide: true })
    expect((await seenBy(anna)).own).toEqual({ railOrder: ['media', 'machines'], wide: true })
    expect((await seenBy(marco)).own).toEqual({})
  })

  it('takes back the last change, and brings it back again', async () => {
    expect((await anna.post(`${own}/undo`)).status).toBe(409)
    await anna.patch(own, { accent: 'cyan' })
    await anna.patch(own, { accent: 'green' })
    await anna.post(`${own}/undo`)
    expect((await seenBy(anna)).own).toEqual({ accent: 'cyan' })
    await anna.post(`${own}/undo`)
    expect((await seenBy(anna)).own).toEqual({ accent: 'green' })
  })

  it('keeps a widget it does not know: its app may come back', async () => {
    const widgets = [{ id: 'weather.today', size: { w: 2, h: 1 } }]
    expect((await anna.patch(own, { widgets })).status).toBe(200)
    expect((await seenBy(anna)).own).toEqual({ widgets })
  })

  it.each([
    { accent: 'url(https://evil.example)' },
    { background: '../../secrets' },
    { density: 'huge' },
    { widgets: [{ id: 'recent', size: { w: 9, h: 1 } }] },
    { railOrder: 'machines' },
    { widgets: [{ ...note, settings: { links: [{ name: 'x', url: 'javascript:alert(1)' }] } }] },
    { homes: [{ id: 'own-lab', name: '', widgets: [] }] },
    { colour: 'red' },
  ])('refuses %j', async (change) => {
    expect((await anna.patch(own, change)).status).toBe(400)
    expect((await seenBy(anna)).own).toEqual({})
  })

  it('takes no more than anybody arranges by hand', async () => {
    const settings = { text: 'x'.repeat(5000) }
    const widgets = Array.from({ length: 50 }, (_, at) => ({
      ...note,
      id: `note:${String(at)}`,
      settings,
    }))
    const answer = await anna.patch(own, { widgets })
    expect(answer.body).toEqual({ code: 'invalid', detail: 'size' })
    expect((await anna.patch(own, { widgets: widgets.slice(0, 20) })).status).toBe(200)
  })

  it('knows the language by the account', async () => {
    await anna.patch(own, { language: 'de' })
    expect(await meOf(anna)).toMatchObject({ language: 'de', preferences: { undoable: false } })
  })

  it('remembers that they were shown around', async () => {
    expect(await meOf(anna)).toMatchObject({ toured: false })
    await anna.post('/api/me/toured')
    expect(await meOf(anna)).toMatchObject({ toured: true })
    expect(await meOf(marco)).toMatchObject({ toured: false })
  })

  it('reaches the other pages of the same person, and nobody else', async () => {
    const told: string[] = []
    const people = [await meOf(marco), await meOf(anna)]
    listen(server.core, (paths, audience) => {
      if (!paths.includes('/session')) return
      for (const { id, name } of people) if (audience({ user: { id } } as never)) told.push(name)
    })
    await anna.patch(own, { grain: false })
    expect(told).toEqual(['anna'])
  })

  it('leaves with the person', async () => {
    await anna.patch(own, { grain: false })
    const { id } = await meOf(anna)
    expect(server.core.db.select().from(preferences).all()).toMatchObject([{ userId: id }])
    const deed = { action: 'person.remove', object: id, typed: 'Anna' } as const
    const answer = await marco.confirmed(deed, 'DELETE', `/api/people/${id}`)
    expect(answer.status).toBe(200)
    expect(server.core.db.select().from(preferences).all()).toEqual([])
  })
})

describe('what everybody begins with', () => {
  it('is set by admins and can be fixed for all others', async () => {
    await anna.patch(own, { accent: 'cyan' })
    const change = { preferences: { accent: 'green' }, locked: ['accent'] }
    expect((await anna.patch('/api/defaults', change)).status).toBe(403)
    expect((await marco.patch('/api/defaults', change)).status).toBe(200)
    expect(await seenBy(anna)).toMatchObject({
      ...{ own: { accent: 'cyan' }, everyone: { accent: 'green' }, locked: ['accent'] },
    })
    expect((await anna.patch(own, { accent: 'red' })).body).toEqual({
      ...{ code: 'forbidden', detail: 'locked' },
    })
    // Giving up one's own choice is always possible.
    expect((await anna.patch(own, { accent: null })).status).toBe(200)
    expect((await seenBy(marco)).locked).toEqual([])
    expect((await marco.patch(own, { accent: 'red' })).status).toBe(200)

    await marco.patch('/api/defaults', { preferences: { accent: null }, locked: [] })
    expect((await marco.get('/api/defaults')).body).toEqual({ preferences: {}, locked: [] })
  })
})

it('tells nobody through the defaults about apps they may not see', async () => {
  const secret = await marco.post('/api/apps', {
    ...{ name: 'Vault', address: 'https://localhost:1', category: 'machines', entry: null },
    ...{ fingerprint: null, embed: false, roleIds: [], groupIds: [] },
  })
  const { id } = secret.body as { id: string }
  const change = {
    railPins: [id, 'page:users'],
    favourites: [`app:${id}`, `app:${id} settings`, 'page:users'],
    start: `app:${id}`,
    keys: { [`go:app:${id}`]: 'alt j', search: 'alt s' },
    alertsFor: { [`app:${id}`]: 'never', 'kind:silent': '15' },
    railOrder: [`app:${id}`, 'media'],
    widgets: [{ ...note, id: 'actions', settings: { entries: [`app:${id}`, 'page:home'] } }],
    homes: [
      { id: 'own-1', name: 'Lab', widgets: [{ ...note, settings: { apps: [`app:${id}`] } }] },
    ],
    ownApps: { [id]: { name: 'Safe', group: 'own-secret' } },
    railGroups: [
      { id: 'own-secret', name: 'Hidden things' },
      { id: 'media', name: 'Films' },
    ],
  }
  expect((await marco.patch('/api/defaults', { preferences: change })).status).toBe(200)
  expect((await seenBy(marco)).everyone).toEqual(change)
  expect((await seenBy(anna)).everyone).toEqual({
    keys: { search: 'alt s' },
    alertsFor: { 'kind:silent': '15' },
    favourites: ['page:users'],
    ...{ railPins: ['page:users'], railOrder: ['media'], ownApps: {} },
    widgets: [{ ...note, id: 'actions', settings: { entries: ['page:home'] } }],
    homes: [{ id: 'own-1', name: 'Lab', widgets: [{ ...note, settings: { apps: [] } }] }],
    railGroups: [{ id: 'media', name: 'Films' }],
  })
})

describe('a file from another installation', () => {
  it('is read as far as it can be used', async () => {
    const answer = await anna.post(`${own}/check`, {
      preferences: { accent: 'cyan', density: 'huge', role: 'owner', wide: true },
    })
    expect(answer.body).toEqual({
      ...{ preferences: { accent: 'cyan', wide: true }, unusable: ['density', 'role'] },
    })
    // Nothing has changed yet.
    expect((await seenBy(anna)).own).toEqual({})
  })
})
