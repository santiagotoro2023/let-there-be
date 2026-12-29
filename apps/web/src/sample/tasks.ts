import { useSyncExternalStore } from 'react'

/** The steps of docs/PROVISIONING.md section 3. */
export const installSteps = [
  'check',
  'place',
  'prepare',
  'pull',
  'start',
  'setUp',
  'publish',
  'connect',
  'protect',
] as const
export type InstallStep = (typeof installSteps)[number]

export interface InstallTask {
  app: string
  name: string
  address: string
  /** Index of the step that runs, or that failed. */
  step: number
  state: 'running' | 'done' | 'failed'
  /** Seconds each finished step took. */
  took: readonly number[]
}

/** This app fails in the prototype, so that a failure can be looked at. */
export const failing = 'nextcloud'
const failsAt = installSteps.indexOf('start')
/** Shorter than in reality. */
const seconds = [1, 2, 1, 4, 3, 2, 2, 1, 2]

let tasks: readonly InstallTask[] = []
const listeners = new Set<() => void>()

function change(app: string, next: (task: InstallTask) => InstallTask): void {
  tasks = tasks.map((task) => (task.app === app ? next(task) : task))
  listeners.forEach((listener) => {
    listener()
  })
}

function run(app: string, step: number): void {
  window.setTimeout(
    () => {
      if (app === failing && step === failsAt) {
        change(app, (task) => ({ ...task, state: 'failed' }))
        return
      }
      const last = step === installSteps.length - 1
      change(app, (task) => ({
        ...task,
        took: [...task.took, seconds[step] ?? 1],
        step: last ? step : step + 1,
        state: last ? 'done' : 'running',
      }))
      if (!last) run(app, step + 1)
    },
    (seconds[step] ?? 1) * 1000,
  )
}

export function install({
  app,
  name,
  address,
}: Pick<InstallTask, 'app' | 'name' | 'address'>): void {
  tasks = [
    ...tasks.filter((task) => task.app !== app),
    { app, name, address, step: 0, state: 'running', took: [] },
  ]
  change(app, (task) => task)
  run(app, 0)
}

export const useTasks = (): readonly InstallTask[] =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => tasks,
  )
