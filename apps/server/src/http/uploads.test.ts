import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { tidyUp } from '../core/housekeeping.ts'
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
const backgrounds = '/api/me/uploads?kind=background'
const icons = '/api/me/uploads?kind=icon'
const photo = (width = 60, height = 40) =>
  sharp({ create: { width, height, channels: 3, background: '#c08040' } })
const drawing = (inside = '<rect width="8" height="8" fill="red"/>') =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8">${inside}</svg>`)

async function upload(who: Browser, url: string, file: Buffer): Promise<string> {
  const { status, body } = await who.send(url, file)
  expect(status).toBe(200)
  return (body as { id: string }).id
}
const files = () => readdirSync(server.core.uploadsDir)

describe('SECURITY 9: uploads', () => {
  it.each(['jpeg', 'png', 'webp', 'avif'] as const)('draws %s anew', async (format) => {
    const sent = await photo()
      .withExif({ IFD0: { Copyright: 'Anna at home' } })
      .toFormat(format)
      .toBuffer()
    expect(sent.toString('latin1')).toContain('Anna at home')
    const id = await upload(anna, backgrounds, sent)
    const { status, body, headers } = await anna.get(`/api/uploads/${id}`)
    expect(status).toBe(200)
    expect(headers).toMatchObject({ 'content-type': 'image/webp' })
    expect(headers['cache-control']).toContain('private')
    expect((body as Buffer).toString('latin1')).not.toContain('Anna at home')
    const { data, info } = await sharp(body as Buffer)
      .raw()
      .toBuffer({ resolveWithObject: true })
    expect(info).toMatchObject({ width: 60, height: 40 })
    // Grey: the browser puts the accent on it.
    expect(data[0]).toBe(data[1])
    expect(data[1]).toBe(data[2])
  })

  it('draws an SVG as pixels, and opens no other file for it', async () => {
    const beside = join(server.core.uploadsDir, '..', 'beside.png')
    writeFileSync(beside, await photo(8, 8).png().toBuffer())
    const outside = `<image href="file://${beside}" width="8" height="8"/><script>1</script>`
    const id = await upload(anna, icons, drawing(outside))
    const { body } = await anna.get(`/api/uploads/${id}`)
    expect(await sharp(body as Buffer).metadata()).toMatchObject({ format: 'webp', width: 128 })
    const { channels } = await sharp(body as Buffer).stats()
    expect(channels.at(-1)?.max).toBe(0)
  })

  it('goes by the content, not by what it is called', async () => {
    const gif = await photo().gif().toBuffer()
    const tiff = await photo().tiff().toBuffer()
    const broken = (await photo(400, 400).png().toBuffer()).subarray(0, 200)
    const page = Buffer.from('<html><script>alert(1)</script></html>')
    for (const file of [gif, tiff, broken, page, Buffer.from('%PDF-1.7')]) {
      const { status, body } = await anna.send(backgrounds, file)
      expect([status, body]).toEqual([400, { code: 'invalid', detail: 'picture' }])
    }
    expect((await anna.post(backgrounds, { file: 'x' })).status).toBe(400)
  })

  it('refuses what is too large, packed or unpacked', async () => {
    expect((await anna.send(backgrounds, Buffer.alloc(10 * 1024 * 1024 + 1))).status).toBe(400)
    const wide = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="30000" height="30000"></svg>',
    )
    expect((await anna.send(backgrounds, wide)).body).toEqual({
      code: 'invalid',
      detail: 'picture',
    })
  })

  it('makes large ones smaller, and turns them the right way', async () => {
    const sent = await photo(5000, 1000).withMetadata({ orientation: 6 }).jpeg().toBuffer()
    const id = await upload(anna, backgrounds, sent)
    const { body } = await anna.get(`/api/uploads/${id}`)
    expect(await sharp(body as Buffer).metadata()).toMatchObject({ width: 320, height: 1600 })
  })

  it('stops somebody who sends one after the other', async () => {
    const small = drawing()
    for (let i = 0; i < 30; i += 1) await upload(anna, icons, small)
    server.wait({ minutes: 20 })
    expect((await anna.send(icons, small)).body).toEqual({
      ...{ code: 'too_many', retryAfterMs: 40 * 60_000 },
    })
    server.wait({ minutes: 61 })
    expect((await anna.send(icons, small)).status).toBe(200)
  })

  it('keeps twenty backgrounds for each person', async () => {
    for (let i = 0; i < 20; i += 1) await upload(anna, backgrounds, drawing())
    expect((await anna.send(backgrounds, drawing())).body).toMatchObject({ detail: 'full' })
    expect((await marco.send(backgrounds, drawing())).status).toBe(200)
  })

  it('belongs to one person, until an admin gives it to everyone', async () => {
    const id = await upload(marco, backgrounds, drawing())
    const name = `upload:${id}`
    expect((await anna.get(`/api/uploads/${id}`)).body).toEqual({ code: 'not_found' })
    expect((await anna.patch(own, { background: name })).status).toBe(400)
    expect((await anna.delete(`/api/me/uploads/${id}`)).status).toBe(404)

    const theirs = await upload(anna, backgrounds, drawing())
    const change = { preferences: { background: `upload:${theirs}` } }
    const look = { id: 'own-1', name: 'Warm', look: { background: `upload:${theirs}` } }
    expect((await marco.patch('/api/defaults', { preferences: { looks: [look] } })).status).toBe(
      400,
    )
    // An admin cannot make somebody's picture public without having it.
    expect((await marco.patch('/api/defaults', change)).status).toBe(400)

    await marco.patch('/api/defaults', { preferences: { background: name } })
    expect((await anna.get(`/api/uploads/${id}`)).status).toBe(200)
    expect((await marco.delete(`/api/me/uploads/${id}`)).body).toMatchObject({ code: 'conflict' })
    await marco.patch('/api/defaults', { preferences: { background: null } })
    expect((await anna.get(`/api/uploads/${id}`)).status).toBe(404)
  })

  it('is listed, chosen, and gone with its file', async () => {
    const id = await upload(anna, backgrounds, drawing())
    expect((await anna.get(backgrounds)).body).toEqual({ uploads: [id] })
    expect((await marco.get(backgrounds)).body).toEqual({ uploads: [] })
    expect((await anna.patch(own, { background: `upload:${id}` })).status).toBe(200)
    expect((await anna.patch(own, { background: 'upload:../../let-there-be.db' })).status).toBe(400)
    await anna.delete(`/api/me/uploads/${id}`)
    expect(files()).toEqual([])
  })

  it('says of a file with settings that a foreign picture does not come along', async () => {
    const id = await upload(marco, backgrounds, drawing())
    const { body } = await anna.post(`${own}/check`, {
      preferences: { background: `upload:${id}`, accent: 'cyan' },
    })
    expect(body).toEqual({ preferences: { accent: 'cyan' }, unusable: ['background'] })
  })

  it('tidies up what nobody shows any more', async () => {
    const [used, dropped] = [
      await upload(anna, icons, drawing()),
      await upload(anna, icons, drawing()),
    ]
    const kept = await upload(anna, backgrounds, drawing())
    await anna.patch(own, { ownApps: { jellyfin: { icon: `upload:${used}` } } })
    writeFileSync(join(server.core.uploadsDir, 'left-behind.webp'), '')
    tidyUp(server.core)
    expect(files().sort()).toEqual([used, dropped, kept].map((id) => `${id}.webp`).sort())
    server.wait({ days: 2 })
    tidyUp(server.core)
    expect(files().sort()).toEqual([used, kept].map((id) => `${id}.webp`).sort())
    expect(existsSync(join(server.core.uploadsDir, `${dropped}.webp`))).toBe(false)
  })
})
