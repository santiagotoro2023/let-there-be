import { gzipSync } from 'node:zlib'
import { setTimeout as pause } from 'node:timers/promises'
import { agentModules } from '@let-there-be/shared'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { tasks as taskTable } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import { record } from './activity.ts'
import type { Apps } from './apps.ts'
import type { Core } from './core.ts'
import { publish } from './events.ts'
import type { Hosts } from './hosts.ts'
import type { Job } from './schedule.ts'
import { administrates } from './sessions.ts'
import type { TaskKind, Tasks } from './tasks.ts'
import { version as own } from './version.ts'

/* After an update of Let There Be, the agents on the machines that it has made follow (D79). */

const input = z.object({
  app: z.string(),
  name: z.string(),
  module: z.enum(agentModules),
  host: z.string(),
  machine: z.string(),
  version: z.string(),
})
export type RenewInput = z.infer<typeof input>

/** Only root gets in there, and it is empty after a start of the machine. */
const folder = '/run/let-there-be-renew'
const unit = 'let-there-be-renew'
/** The installer may have to wait until the updates of the system are done. */
const patienceMs = 15 * 60_000

const shell = (script: string) => ['/bin/sh', '-c', script]
/**
 * As a service of its own: the installer may bring a newer guest agent, and what that one has begun
 * would end with it.
 */
const begin = [
  `cd ${folder}`,
  'cat agent.gz.* | gunzip >agent',
  'cat install.gz.* | gunzip >install',
  'bash install >log 2>&1 </dev/null',
].join(' && ')

export const renewAgent = (
  apps: Apps,
  hosts: Hosts,
  { every = 2000 }: { every?: number } = {},
): TaskKind<RenewInput> => ({
  id: 'host.renew',
  input,
  thing: ({ name }) => name,
  app: ({ app }) => app,
  lasting: true,
  // One after the other. If a new agent has a fault, the others still have theirs.
  lock: () => 'agents',
  steps: [
    {
      id: 'agent',
      run: async ({ core, input: wish, signal, say }) => {
        const { app, host, machine, module, version } = wish
        const reached = apps.reach(host)
        const inside = reached?.connector.inside
        if (!reached || !inside) throw new Problem('not_found')
        const run = (script: string) => inside.run(reached.context(signal), machine, shell(script))
        const isRunning = `systemctl is-active --quiet ${unit}`

        // A restart of ours does not end it, and then it only has to be waited for.
        const state = await run(`if ${isRunning}; then echo running; else uname -m; fi`)
        if (state.trim() !== 'running') {
          const arch = state.trim() === 'aarch64' ? 'arm64' : 'amd64'
          const { program, script } = hosts.agentFor(module, arch, {
            ...{ renew: 'yes', asked: 'yes', own: 'yes', program: `${folder}/agent` },
          })
          await run(`rm -rf ${folder} && mkdir -m 700 ${folder}`)
          const write = (name: string, bytes: Buffer) =>
            inside.write(reached.context(signal), machine, `${folder}/${name}`, gzipSync(bytes))
          await write('agent.gz', program)
          await write('install.gz', Buffer.from(script))
          await run(
            `systemd-run --quiet --collect --unit=${unit} /bin/sh -c '${begin}; echo $? >${folder}/ended'`,
          )
        }
        const end = Date.now() + patienceMs
        for (;;) {
          const ended = await run(`cat ${folder}/ended 2>/dev/null || true`).catch(
            (error: unknown) => {
              // It is away for a moment while it is renewed itself.
              if (signal.aborted || Date.now() > end) throw error
              return ''
            },
          )
          if (ended.trim() !== '') {
            const lines = (await run(`cat ${folder}/log; rm -rf ${folder}`)).split('\n')
            for (const line of lines) if (line.trim() !== '') say(line)
            if (ended.trim() !== '0') throw new Problem('refused', { detail: 'install_failed' })
            break
          }
          if (Date.now() > end) throw new Problem('timeout', { detail: 'machine' })
          await pause(every, undefined, { signal })
        }
        if ((await apps.askAgent(app, signal)) !== version) {
          throw new Problem('refused', { detail: 'install_failed' })
        }
        record(core, {
          ...{ userId: null, kind: 'host.renewed', app, thing: wish.name, details: { version } },
          from: 'app',
        })
        publish(core, ['/apps', `/apps/${app}/settings`], (viewer) => administrates(core, viewer))
      },
    },
  ],
})

/** Begins it for every machine that needs it, once for each version. */
export const renewing = (
  apps: Apps,
  tasks: Tasks,
  kind: TaskKind<RenewInput>,
  version = own,
): Job => ({
  id: 'agents',
  when: { every: () => 60_000 },
  run: (core: Core) => {
    const past = core.db
      .select({ input: taskTable.input })
      .from(taskTable)
      .where(eq(taskTable.kind, kind.id))
      .all()
      .map((row) => input.parse(row.input))
    for (const { app, name, module, host, machine } of apps.oldAgents()) {
      // One that failed waits for somebody: "Try again" is in the list of tasks.
      if (past.some((one) => one.app === app && one.version === version)) continue
      tasks.begin(kind, { app, name, module, host, machine, version }, null)
    }
  },
})
