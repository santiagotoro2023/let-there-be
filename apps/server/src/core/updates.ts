import {
  accessSync,
  constants,
  existsSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { brand, release, updateProblems, type UpdateView } from '@let-there-be/shared'
import { z } from 'zod'
import { Problem } from '../problem.ts'
import { record } from './activity.ts'
import { raise, resolve } from './alerts.ts'
import type { Core } from './core.ts'
import { publish } from './events.ts'
import { Http } from './http.ts'
import type { Job } from './schedule.ts'
import { administrates } from './sessions.ts'
import { defineSetting, getSetting, setSetting } from './settings.ts'
import { version as own } from './version.ts'

const minute = 60_000
const day = 24 * 60 * minute
/** Nobody is still at it after that. The machine was switched off in between. */
const longestUpdate = 15 * minute

export interface UpdatePlaces {
  /** Who knows the newest release. Without it, nobody is ever asked: development and tests. */
  releases?: URL
  /** A request for the machine goes in here. */
  requestDir?: string
  /** What `deploy/update.sh` says. This app can only read it. */
  updatesDir?: string
}

const setting = defineSetting({
  key: 'updates',
  schema: z.strictObject({
    watch: z.boolean(),
    latest: release.nullable(),
    lookedAt: z.string().nullable(),
    failed: z.boolean(),
    /** The version that ran last time, to notice that this one is new. */
    ran: z.string().nullable(),
  }),
  fallback: { watch: true, latest: null, lookedAt: null, failed: false, ran: null },
})

/** The parts of GitHub's answer that count here. `latest` never is a draft or a trial version. */
const answer = z.object({
  tag_name: z.string().regex(/^v\d{1,5}\.\d{1,5}\.\d{1,5}$/),
  html_url: z.url().startsWith('https://github.com/'),
  published_at: z.iso.datetime(),
})

const status = z.object({
  state: z.enum(['running', 'done', 'failed']),
  version: z.string().max(20),
  problem: z.enum(['', ...updateProblems]),
  at: z.iso.datetime(),
})

/** Whether `one` is a later version than `other`. */
export function isNewer(one: string, other: string): boolean {
  const [first, second] = [one, other].map((text) => text.split('.').map(Number))
  const at = first?.findIndex((part, index) => part !== second?.[index]) ?? -1
  return at >= 0 && (first?.[at] ?? 0) > (second?.[at] ?? 0)
}

/** Tells about a newer version, and asks the machine for it. It never installs anything itself. */
export class Updates {
  readonly #core: Core
  readonly #places: UpdatePlaces
  readonly #current: string

  constructor(core: Core, places: UpdatePlaces = {}, current = own) {
    this.#core = core
    this.#places = places
    this.#current = current
  }

  view(): UpdateView {
    const { watch, latest, lookedAt, failed } = getSetting(this.#core, setting)
    return {
      ...{ current: this.#current, watch, lookedAt, failed },
      next: latest && isNewer(latest.version, this.#current) ? latest : null,
      canInstall: this.#canInstall(),
      progress: this.#progress(),
    }
  }

  setWatch(watch: boolean): void {
    this.#change({ watch })
  }

  /** Asks for the newest release. Sends nothing about this installation. */
  async look(signal?: AbortSignal): Promise<void> {
    const { releases } = this.#places
    if (!releases) return
    const http = new Http({ base: releases, allowLocal: this.#core.allowLocal })
    try {
      const { status: code, body } = await http.send(releases, {
        headers: {
          accept: 'application/vnd.github+json',
          'user-agent': brand.id,
          'x-github-api-version': '2022-11-28',
        },
        ...(signal && { signal }),
      })
      // There is none yet.
      if (code !== 200 && code !== 404) throw new Error(`the answer was ${String(code)}`)
      const found = code === 200 ? answer.parse(JSON.parse(body.toString())) : undefined
      const latest = found
        ? {
            version: found.tag_name.slice(1),
            url: found.html_url,
            publishedAt: found.published_at,
          }
        : null
      this.#change({ latest, lookedAt: this.#core.now().toISOString(), failed: false })
    } catch (error) {
      if (signal?.aborted) return
      // Somebody without internet does not need an alarm about it. The page says it.
      this.#core.log.info({ err: error }, 'the newest release could not be found out')
      this.#change({ failed: true })
    } finally {
      await http.close()
    }
    this.#tellBell()
  }

  /** Leaves a request for the machine, which checks everything again. */
  install(version: string): void {
    const { next, progress } = this.view()
    if (next?.version !== version) throw new Problem('not_found')
    if (progress && progress.state !== 'failed') {
      throw new Problem('conflict', { detail: 'running' })
    }
    const { requestDir } = this.#places
    if (!requestDir || !this.#canInstall()) throw new Problem('conflict')
    // Whole before it has its name, because the machine takes it the moment it is there.
    const file = join(requestDir, 'version')
    writeFileSync(`${file}.new`, version)
    renameSync(`${file}.new`, file)
    this.#tell()
  }

  /** At every start: is this another version than last time? */
  greet(): void {
    const { ran } = getSetting(this.#core, setting)
    if (ran !== this.#current) {
      if (ran !== null) {
        record(this.#core, {
          ...{ userId: null, kind: 'update.installed', from: 'app' },
          thing: `${brand.name} ${this.#current}`,
        })
      }
      this.#change({ ran: this.#current })
    }
    this.#tellBell()
  }

  readonly watch: Job = {
    id: 'updates',
    when: { every: () => 60 * minute },
    run: async (core, signal) => {
      const { watch, lookedAt } = getSetting(core, setting)
      const isRecent = lookedAt && core.now().getTime() - Date.parse(lookedAt) < day
      if (watch && !isRecent) await this.look(signal)
    },
  }

  #canInstall(): boolean {
    const { requestDir, updatesDir } = this.#places
    if (!requestDir || !updatesDir) return false
    try {
      accessSync(requestDir, constants.W_OK)
      accessSync(updatesDir, constants.R_OK)
      return true
    } catch {
      return false
    }
  }

  #progress(): UpdateView['progress'] {
    const { requestDir, updatesDir } = this.#places
    if (!requestDir || !updatesDir) return null
    const request = join(requestDir, 'version')
    try {
      if (existsSync(request)) {
        return {
          state: 'waiting',
          version: readFileSync(request, 'utf8').slice(0, 20),
          problem: null,
          since: statSync(request).mtime.toISOString(),
        }
      }
      const said = status.parse(JSON.parse(readFileSync(join(updatesDir, 'status.json'), 'utf8')))
      const { state, version, problem, at: since } = said
      // Done is nothing to talk about any more, and neither is what a later update has made good.
      if (state === 'done' || !isNewer(version, this.#current)) return null
      const isOver = Date.now() - Date.parse(since) > longestUpdate
      if (state === 'running' && !isOver) return { state, version, problem: null, since }
      return { state: 'failed', version, problem: problem === '' ? 'stuck' : problem, since }
    } catch {
      // Nobody has ever updated here.
      return null
    }
  }

  #tellBell(): void {
    const { next } = this.view()
    if (next) {
      raise(this.#core, { key: 'update.new', kind: 'update_new', thing: next.version })
    } else resolve(this.#core, 'update.new')
  }

  #change(part: Partial<z.infer<typeof setting.schema>>): void {
    setSetting(this.#core, setting, { ...getSetting(this.#core, setting), ...part })
    this.#tell()
  }

  #tell(): void {
    publish(this.#core, ['/updates'], (viewer) => administrates(this.#core, viewer))
  }
}
