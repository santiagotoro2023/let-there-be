import type {
  PortForm,
  SiteForm,
  WebCertificates,
  WebChanges,
  WebPreview,
  WebServer,
  WebWish,
} from '@let-there-be/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { saveCredentials } from '../../core/credentials.ts'
import {
  addConnection,
  setUpOwner,
  startTestServer,
  type Browser,
  type TestServer,
} from '../../testing/server.ts'

/**
 * What our side expects of the agent beside an NGINX, through our own API. Runs against the fake with
 * every check, and against the real one by hand, so that both stay the same.
 */
export function speaksWithNginx(
  title: string,
  open: () => Promise<{
    address: URL
    secret: string
    fingerprint?: string
    close: () => Promise<void>
  }>,
): void {
  describe(title, () => {
    let server: TestServer
    let owner: Browser
    let close: () => Promise<void>

    beforeAll(async () => {
      const agent = await open()
      close = agent.close
      server = await startTestServer()
      owner = (await setUpOwner(server)).browser
      const { address, fingerprint = null, secret } = agent
      addConnection(server, {
        ...{ id: 'nginx', connector: 'nginx', address: address.href, fingerprint },
      })
      saveCredentials(server.core, { connectionId: 'nginx', userId: null }, { secret })
    })
    afterAll(async () => {
      await server.close()
      await close()
    })

    const read = (id: string, query = '') => owner.get(`/api/apps/nginx/reads/${id}${query}`)
    const now = async () => (await read('server')).body as WebServer
    const see = (wish: WebWish) => owner.post('/api/apps/nginx/reads/preview', wish)
    const run = (action: string, body: object) =>
      owner.post(`/api/apps/nginx/actions/${action}`, body)
    const draftOf = ({ files }: WebPreview) => ({
      files: files.map(({ path, digest, text, link }) => ({ path, digest, text, link })),
    })
    const apply = async (preview: WebPreview) => {
      const draft = draftOf(preview)
      const deed = {
        ...{ action: 'nginx.config.change', object: `nginx/${draft.files.at(-1)?.path ?? ''}` },
      }
      const { body } = await owner.post('/api/confirmations', deed)
      owner.headers = { 'x-confirmation': (body as { token: string }).token }
      const done = await run('config.change', draft)
      owner.headers = {}
      return done
    }
    const answer = async (said: 'keep' | 'back') =>
      run(`config.${said}`, { id: (await now()).waiting?.id })
    /** The whole way, as somebody goes it. */
    const change = async (wish: WebWish) => {
      const { body, status } = await see(wish)
      expect({ status, body }).toMatchObject({ status: 200, body: { works: true } })
      expect(await apply(body as WebPreview)).toMatchObject({ status: 200 })
      expect(await answer('keep')).toMatchObject({ status: 200 })
    }
    const form = (more: Partial<SiteForm> = {}): SiteForm => ({
      names: ['docs.example.ch'],
      target: { scheme: 'http', host: '127.0.0.1', port: 8000 },
      ...{ websocket: true, upload: 100, allowed: [], certificate: null, forced: true, more: '' },
      ...more,
    })
    const site = async (name = 'docs.example.ch') =>
      (await now()).sites.find(({ names }) => names.includes(name))
    const fileOf = async () => (await site())?.file ?? ''

    it('makes a site that waits for an answer, and goes away without one', async () => {
      const preview = (await see({ form: form(), file: null })).body as WebPreview
      expect(preview).toMatchObject({ works: true })
      expect(preview.files.every(({ before }) => before === null)).toBe(true)
      // To look at it changes nothing.
      expect(await site()).toBeUndefined()
      expect(await apply(preview)).toMatchObject({ status: 200 })
      expect((await now()).waiting?.secondsLeft).toBeGreaterThan(30)
      expect(await answer('back')).toMatchObject({ status: 200 })
      expect(await site()).toBeUndefined()

      await change({ form: form(), file: null })
      expect(await site()).toMatchObject({
        ...{ kind: 'ours', isOn: true, form: form(), targets: ['http://127.0.0.1:8000'] },
      })
    })

    it('changes it, and makes no second one with the same file', async () => {
      const next = form({ upload: 0, allowed: ['192.168.1.0/24'] })
      await change({ form: next, file: await fileOf() })
      expect((await site())?.form).toEqual(next)
      expect(await see({ form: next, file: null })).toMatchObject({
        ...{ status: 409, body: { detail: 'site_there' } },
      })
    })

    it('forwards ports to other machines, and changes nothing else', async () => {
      const desktop: PortForm = {
        ...{ name: 'Desktop', protocol: 'both', port: 3390, allowed: ['127.0.0.0/8'], isOn: true },
        target: { host: '127.0.0.1', port: 8000 },
      }
      const sites = (await now()).sites.length
      const { ports } = await now()
      expect(ports).toMatchObject({ missing: null, ours: [], others: [], isChanged: false })
      const { body } = await see({ ports: [desktop] })
      const preview = body as WebPreview
      expect(preview).toMatchObject({ works: true })
      // The first time, NGINX has to be told where to look.
      expect(preview.files.map(({ path }) => path)).toEqual([
        expect.stringMatching(/\/nginx\.conf$/),
        ports.file,
      ])
      await change({ ports: [desktop] })
      expect((await now()).ports).toMatchObject({ ours: [desktop], others: [], isChanged: false })
      expect((await now()).sites).toHaveLength(sites)

      const second: PortForm = {
        ...{ name: 'Game', protocol: 'udp', port: 27_015, allowed: [], isOn: true },
        target: { host: '10.0.0.40', port: 27_015 },
      }
      const both = [{ ...desktop, isOn: false }, second]
      const next = (await see({ ports: both })).body as WebPreview
      expect(next.files.map(({ path }) => path)).toEqual([ports.file])
      expect(next.files[0]?.text).not.toContain('3390;')
      await change({ ports: both })
      expect((await now()).ports.ours).toEqual(both)

      // Where the sites are, and two for one port, is not taken at all.
      expect(await see({ ports: [{ ...desktop, port: 80 }] })).toMatchObject({
        ...{ status: 409, body: { detail: 'port_of_sites' } },
      })
      expect((await see({ ports: [desktop, { ...second, port: 3390 }] })).status).toBe(400)
      await change({ ports: [] })
      expect((await now()).ports.ours).toEqual([])
    })

    it('says where a mistake is, and leaves everything as it was', async () => {
      const file = await fileOf()
      const before = (await site())?.form
      const wrong = (await see({ form: form({ more: 'nonsense on;' }), file })).body as WebPreview
      expect(wrong.works).toBe(false)
      const [said] = wrong.sayings.filter(({ level }) => level === 'emerg')
      expect(said?.text).toContain('nonsense')
      const text = wrong.files.at(-1)?.text ?? ''
      expect(text.split('\n')[(said?.line ?? 0) - 1]).toContain('nonsense on;')
      const refused = await apply(wrong)
      expect(refused.status).toBeGreaterThanOrEqual(400)
      expect(refused.body).toMatchObject({ code: 'refused' })
      expect(await now()).toMatchObject({ isBroken: false, waiting: null })
      expect((await site())?.form).toEqual(before)
    })

    it('notices what somebody changes by hand, and does not write over it', async () => {
      const at = await fileOf()
      const file = async () =>
        (await read('file', `?path=${encodeURIComponent(at)}`)).body as {
          text: string
          digest: string
        }
      const old = await file()
      const text = `${old.text}# mine\n`
      const stale = (await see({ form: form(), file: at })).body as WebPreview
      await change({ files: [{ path: at, digest: old.digest, text, link: '' }] })
      expect(await site()).toMatchObject({ kind: 'changed' })
      expect(await apply(stale)).toMatchObject({
        ...{ status: 409, body: { detail: 'file_changed' } },
      })
      expect((await file()).text).toBe(text)
      // Going back to how it was before is a change like any other.
      const [last] = ((await read('changes')).body as WebChanges).changes
      expect(last).toMatchObject({ state: 'kept', files: [at] })
      await change({ before: last?.id ?? '' })
      expect(await site()).toMatchObject({ kind: 'ours' })
    })

    it('turns a site off and on again, and deletes it', async () => {
      const whole = (await site())?.form
      await change({ turn: await fileOf(), on: false })
      expect(await site()).toMatchObject({ isOn: false, kind: 'ours', form: whole })
      await change({ turn: await fileOf(), on: true })
      expect(await site()).toMatchObject({ isOn: true, form: whole })
      await change({ remove: await fileOf() })
      expect(await site()).toBeUndefined()
    })

    it('keeps the way to certificates, and never reads out what opens the DNS', async () => {
      const way = { authority: '', root: '', email: '', resolvers: [], wait: 0 }
      const values = { CF_DNS_API_TOKEN: 'opens-the-dns' }
      const set = { ...way, provider: 'cloudflare', values }
      expect(await run('certificate.way', set)).toMatchObject({ status: 200 })
      const seen = async () => (await read('certificates')).body as WebCertificates
      expect(await seen()).toMatchObject({
        way: { ...way, provider: 'cloudflare', given: ['CF_DNS_API_TOKEN'] },
      })
      expect(JSON.stringify(await seen())).not.toContain('opens-the-dns')
      // What is not said again stays, unless somebody else keeps the domain now.
      await run('certificate.way', { ...set, wait: 5, values: {} })
      expect((await seen()).way).toMatchObject({ wait: 5, given: ['CF_DNS_API_TOKEN'] })
      await run('certificate.way', { ...set, provider: 'hetzner', values: {} })
      expect((await seen()).way?.given).toEqual([])
    })

    it('refuses what would run a program of somebody else', async () => {
      const path = '/etc/nginx/conf.d/let-there-be-bad.conf'
      const wish = { files: [{ path, digest: '', text: 'load_module /tmp/x.so;\n', link: '' }] }
      expect(await see(wish)).toMatchObject({ body: { code: 'refused' } })
      const outside = { files: [{ ...wish.files[0], path: '/etc/passwd' }] } as WebWish
      expect(await see(outside)).toMatchObject({ status: 400 })
    })
  })
}
