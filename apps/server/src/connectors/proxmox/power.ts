import { Problem } from '../../problem.ts'
import type { Listener } from '../contract.ts'
import * as answers from './answers.ts'
import { ask, begin, followTask, nodeOf, nothing, path, pause, quiet, refusal } from './api.ts'
import { find, type Context } from './machines.ts'

const isOn = async (context: Context, base: string): Promise<boolean> =>
  (await ask(context, { path: `${base}/status/current` }, answers.machineStatus)).status ===
  'running'

const tasksOf = (context: Context, node: string, id: string, source: 'active' | 'all') =>
  ask(
    context,
    { path: path`/nodes/${node}/tasks`, values: { vmid: id, source, limit: 20 } },
    answers.tasks,
  )

/** So long may Proxmox take between the end of a machine and its new start. */
const mostSeconds = 60

/**
 * For Proxmox a restart is over when the machine is off. Then a task of its own starts it again, and
 * that one can fail, for example because another machine has its graphics card.
 */
export async function followRestart(
  context: Context,
  task: string,
  listener: Listener,
): Promise<void> {
  await followTask(context, task, listener)
  const [, , , , began = '', , id = ''] = task.split(':')
  const { base, node } = await find(context, id)
  const since = Number.parseInt(began, 16)
  for (let waited = 0; waited < mostSeconds * 2; waited += 1) {
    if (await isOn(context, base)) return
    const starts = (await tasksOf(context, node, id, 'all')).filter(
      ({ type, starttime }) => /^(?:qm|vz)start$/.test(type) && starttime >= since,
    )
    const failed = starts.find(({ endtime, status }) => endtime !== undefined && status !== 'OK')
    if (failed && !failed.status?.startsWith('WARNINGS')) throw refusal(500, failed.status ?? '')
    await pause(500, context.signal)
  }
  throw new Problem('timeout', { detail: nodeOf(task) })
}

/**
 * A restart waits for a system that may never answer, and until then Proxmox refuses to switch the
 * machine off. Whoever wants that does not want to wait for it. But Proxmox still remembers that it
 * wanted to start it again, and does so after the next stop. Only then it has forgotten.
 */
async function endRestart(context: Context, base: string, node: string, id: string) {
  const waiting = (await tasksOf(context, node, id, 'active')).filter(
    ({ type, endtime }) => endtime === undefined && /^(?:qm|vz)reboot$/.test(type),
  )
  if (waiting.length === 0) return
  for (const { upid: task } of waiting) {
    const call = { method: 'DELETE', path: path`/nodes/${node}/tasks/${task}` } as const
    await ask(context, call, nothing)
    // It ends as failed, and that is how it should be.
    await followTask(context, task, quiet).catch((error: unknown) => {
      if (context.signal.aborted) throw error
    })
  }
  if (!(await isOn(context, base))) return
  await followTask(context, await begin(context, { path: `${base}/status/stop` }), quiet)
  // It mostly takes two seconds. One that stays off has not been remembered.
  for (let waited = 0; waited < 20; waited += 1) {
    if (await isOn(context, base)) return
    await pause(500, context.signal)
  }
}

/** When we have seen a virtual machine go off, by its address and number. */
const wentOff = new Map<string, number>()
const cleanUpMs = 2000
const keyFor = ({ address }: Context, id: string) => `${address.href}${id}`

/** Waits for the end of a machine, and remembers when that was. */
export async function followEnd(context: Context, task: string, listener: Listener): Promise<void> {
  await followTask(context, task, listener)
  const [, , , , , type = '', id = ''] = task.split(':')
  if (!type.startsWith('qm')) return
  const now = performance.now()
  for (const [key, at] of wentOff) if (now - at > cleanUpMs) wentOff.delete(key)
  wentOff.set(keyFor(context, id), now)
}

/**
 * Proxmox tidies up after a virtual machine about a second after its end. If it runs again by then, it
 * takes it for the old one, and keeps it locked for half a minute.
 */
export async function switchOn(context: Context, { id }: { id: string }): Promise<string> {
  const { base } = await find(context, id)
  const since = performance.now() - (wentOff.get(keyFor(context, id)) ?? -Infinity)
  if (since < cleanUpMs) await pause(cleanUpMs - since, context.signal)
  return begin(context, { path: `${base}/status/start` })
}

/** Off at once, whatever the system inside is doing. */
export async function switchOff(
  context: Context,
  { id }: { id: string },
): Promise<string | undefined> {
  const { base, node } = await find(context, id)
  await endRestart(context, base, node, id)
  const call = { path: `${base}/status/stop` }
  try {
    // Otherwise it would wait for the end of a shutdown that nobody listens to.
    return await begin(context, { ...call, values: { 'overrule-shutdown': true } })
  } catch (error) {
    // Older versions do not know that word.
    if (!(error instanceof Problem) || !error.body.detail?.includes('overrule-shutdown')) {
      throw error
    }
    return begin(context, call)
  }
}
